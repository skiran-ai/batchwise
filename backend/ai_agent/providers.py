import abc
import base64
import json
import os
import re
import urllib.error
import urllib.request
from datetime import date


SCHEMA_PROMPT = """
You are an expert pharmacy ERP data extraction assistant.
Extract all medicine line items from the supplier invoice into strict JSON format.

Respond ONLY with a valid JSON object matching this exact schema, with NO commentary:
{
  "supplier_name": "Supplier or Distributor Company Name",
  "invoice_number": "Invoice or Bill Number",
  "invoice_date": "YYYY-MM-DD",
  "items": [
    {
      "drug_name": "Medicine name (e.g. Dolo 650, Augmentin 625)",
      "batch_number": "Alphanumeric batch string",
      "expiry_date": "YYYY-MM-DD",
      "quantity": 10,
      "purchase_rate": 20.00,
      "mrp": 32.00,
      "sale_rate": 30.00
    }
  ]
}
"""


class BaseLLMProvider(abc.ABC):
    """Abstract interface for invoice extraction backends (Cloud API, Ollama, Rule fallback)."""

    @abc.abstractmethod
    def extract_bill_data(self, invoice_text: str = "", image_bytes: bytes | None = None, mime_type: str = "image/jpeg") -> dict:
        pass


class OpenAICompatibleProvider(BaseLLMProvider):
    """
    Production cloud LLM / Vision extractor using LLM_API_KEY + LLM_BASE_URL from environment.
    Supports both text and uploaded distributor invoice photos.
    """

    def __init__(self, api_key: str, base_url: str, model: str):
        self.api_key = api_key
        self.base_url = base_url.rstrip('/')
        self.model = model

    def extract_bill_data(self, invoice_text: str = "", image_bytes: bytes | None = None, mime_type: str = "image/jpeg") -> dict:
        content_parts = [{"type": "text", "text": f"{SCHEMA_PROMPT}\n\nINVOICE TEXT:\n\"\"\"{invoice_text}\"\"\""}]
        if image_bytes:
            b64 = base64.b64encode(image_bytes).decode('utf-8')
            content_parts.append({
                "type": "image_url",
                "image_url": {"url": f"data:{mime_type};base64,{b64}"}
            })

        payload = json.dumps({
            "model": self.model,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": content_parts}],
            "max_tokens": 1500,
            "temperature": 0.1,
        }).encode('utf-8')

        req = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=payload,
            headers={
                'Content-Type': 'application/json',
                'Authorization': f'Bearer {self.api_key}',
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = json.loads(resp.read().decode('utf-8'))
                raw_json = body['choices'][0]['message']['content']
                return json.loads(raw_json)
        except Exception:
            return RuleBasedFallbackProvider().extract_bill_data(invoice_text)


class OllamaProvider(BaseLLMProvider):
    """Local GPU/CPU LLM via Ollama (configured via OLLAMA_HOST and OLLAMA_MODEL env vars)."""

    def __init__(self, model_name: str | None = None, host: str | None = None):
        self.model_name = model_name or os.environ.get("OLLAMA_MODEL", "llama3.2")
        self.host = (host or os.environ.get("OLLAMA_HOST", "http://localhost:11434")).rstrip('/')

    def extract_bill_data(self, invoice_text: str = "", image_bytes: bytes | None = None, mime_type: str = "image/jpeg") -> dict:
        prompt = f'{SCHEMA_PROMPT}\n\nINVOICE TEXT:\n"""{invoice_text}"""'
        body_dict = {
            "model": self.model_name,
            "prompt": prompt,
            "format": "json",
            "stream": False,
        }
        if image_bytes:
            body_dict["images"] = [base64.b64encode(image_bytes).decode('utf-8')]

        req = urllib.request.Request(
            f"{self.host}/api/generate",
            data=json.dumps(body_dict).encode('utf-8'),
            headers={'Content-Type': 'application/json'}
        )

        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                result = json.loads(response.read().decode('utf-8'))
                return json.loads(result['response'])
        except Exception:
            return RuleBasedFallbackProvider().extract_bill_data(invoice_text)


class RuleBasedFallbackProvider(BaseLLMProvider):
    """Deterministic pattern-based extractor ensuring offline/fallback reliability."""

    def extract_bill_data(self, invoice_text: str = "", image_bytes: bytes | None = None, mime_type: str = "image/jpeg") -> dict:
        inv_match = re.search(r'(?:INV|BILL|INVOICE)[\s#:-]*(?:NO[\s.:-]*)?([A-Z0-9-]+)', invoice_text, re.IGNORECASE)
        invoice_number = inv_match.group(1) if inv_match else f"INV-{date.today().strftime('%Y%m%d')}"

        supplier_match = re.search(r'(?:FROM|SUPPLIER|DISTRIBUTOR)[\s:-]*([^\n,]+)', invoice_text, re.IGNORECASE)
        supplier_name = supplier_match.group(1).strip() if supplier_match else "Standard Pharma Distributors"

        items = []
        for line in invoice_text.strip().split('\n'):
            match = re.search(
                r'(?:\d+\.\s*)?([A-Za-z0-9\s]+?)\s+(?:BATCH|LOT|B\.NO)?\s*([A-Z0-9-]+)\s+(\d{4}-\d{2}-\d{2}|\d{2}/\d{2}|\d{2}/\d{4})\s+(\d+)\s+([\d.]+)\s+([\d.]+)(?:\s+([\d.]+))?',
                line,
                re.IGNORECASE
            )
            if match:
                name, batch, exp, qty, prate, mrp, srate = match.groups()
                if '/' in exp:
                    parts = exp.split('/')
                    exp = f"20{parts[1]}-{parts[0]}-28" if len(parts[1]) == 2 else f"{parts[1]}-{parts[0]}-28"

                prate_val = float(prate)
                mrp_val = float(mrp)
                srate_val = float(srate) if srate else mrp_val

                items.append({
                    "drug_name": name.strip(),
                    "batch_number": batch.strip(),
                    "expiry_date": exp,
                    "quantity": int(qty),
                    "purchase_rate": prate_val,
                    "mrp": mrp_val,
                    "sale_rate": srate_val
                })

        return {
            "supplier_name": supplier_name,
            "invoice_number": invoice_number,
            "invoice_date": date.today().isoformat(),
            "items": items
        }


def get_llm_provider() -> BaseLLMProvider:
    """
    Factory:
    1. Cloud OpenAI-compatible API when LLM_API_KEY is set (production cloud deployments)
    2. Local Ollama instance when reachable
    3. Deterministic rule-based parser
    """
    api_key = os.environ.get("LLM_API_KEY", "").strip()
    if api_key:
        return OpenAICompatibleProvider(
            api_key=api_key,
            base_url=os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1"),
            model=os.environ.get("LLM_MODEL", "gpt-4o-mini"),
        )

    ollama_host = os.environ.get("OLLAMA_HOST", "http://localhost:11434").rstrip('/')
    try:
        with urllib.request.urlopen(f"{ollama_host}/api/tags", timeout=1) as resp:
            if resp.status == 200:
                return OllamaProvider(host=ollama_host)
    except Exception:
        pass
    return RuleBasedFallbackProvider()
