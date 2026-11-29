import React, { useEffect, useRef } from 'react';

const SHADER_VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const SHADER_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uAccent;
uniform float uFlutes;
uniform float uAngle;
uniform float uRefract;
uniform float uAberr;
uniform float uHighlight;
uniform float uGrain;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.0;
    a *= 0.5;
  }
  return v;
}

vec3 sampleClinicalField(vec2 uv) {
  float aspect = max(uRes.x / max(uRes.y, 1.0), 0.1);
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime * 0.055;
  vec2 c = p - vec2(0.55 * aspect, 0.52);
  float r = length(c);
  float ang = atan(c.y, c.x) + r * 1.45 - t;
  vec2 q = vec2(cos(ang), sin(ang)) * r;
  float wave = fbm(q * 2.1 + vec2(t, -t * 0.7));
  vec3 base = mix(uColA, uColB, smoothstep(0.28, 0.76, wave));

  // Soft clinical emerald-teal atmospheric glow following pointer with heavy momentum
  vec2 m = vec2(uPointer.x * aspect, uPointer.y);
  float dist = length(p - m) + 0.12 * (fbm(p * 2.6 + t * 2.0) - 0.5);
  float aura = 1.0 - smoothstep(0.0, 0.58, dist);
  vec3 tinted = mix(base, uAccent, aura * 0.14);

  // Seamless fade back into canvas porcelain at bottom edge
  float bottomFade = smoothstep(0.0, 0.16, uv.y);
  return mix(uColA, tinted, bottomFade);
}

void main() {
  vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));
  float aspect = max(uRes.x / max(uRes.y, 1.0), 0.1);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float ca = cos(uAngle);
  float sa = sin(uAngle);
  float across = ca * p.x - sa * p.y;
  float bend = fract(across * uFlutes) * 2.0 - 1.0;

  vec2 dir = vec2(ca, -sa);
  vec2 off = dir * bend * uRefract;
  off.x /= aspect;
  vec2 ab = dir * uAberr;
  ab.x /= aspect;

  vec3 col;
  col.r = sampleClinicalField(uv + off + ab).r;
  col.g = sampleClinicalField(uv + off).g;
  col.b = sampleClinicalField(uv + off - ab).b;

  col *= 1.0 - 0.025 * bend * bend;
  col += uHighlight * pow(max(0.0, 1.0 - abs(bend)), 7.0);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 43.0) - 0.5) * uGrain;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

/**
 * Full-bleed WebGL fluted clinical-glass shader backdrop.
 * Automatically pauses offscreen, caps DPR at 1.5, and falls back to CSS canvas cleanly.
 */
export default function ClinicalShaderBackdrop({ className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let gl;
    try {
      const opts = {
        antialias: false,
        alpha: false,
        powerPreference: 'low-power',
      };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    } catch {
      gl = null;
    }
    if (!gl) return undefined;

    const compile = (type, src) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vert = compile(gl.VERTEX_SHADER, SHADER_VERT);
    const frag = compile(gl.FRAGMENT_SHADER, SHADER_FRAG);
    if (!vert || !frag) return undefined;

    const prog = gl.createProgram();
    if (!prog) return undefined;
    gl.attachShader(prog, vert);
    gl.attachShader(prog, frag);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return undefined;
    }

    gl.useProgram(prog);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const U = (name) => gl.getUniformLocation(prog, name);
    gl.uniform3fv(U('uColA'), [0.972, 0.980, 0.988]);
    gl.uniform3fv(U('uColB'), [0.898, 0.968, 0.941]);
    gl.uniform3fv(U('uAccent'), [0.055, 0.698, 0.494]);
    gl.uniform1f(U('uFlutes'), 7.0);
    gl.uniform1f(U('uAngle'), (28 * Math.PI) / 180);
    gl.uniform1f(U('uRefract'), 0.026);
    gl.uniform1f(U('uAberr'), 0.0022);
    gl.uniform1f(U('uHighlight'), 0.045);
    gl.uniform1f(U('uGrain'), 0.018);

    const uRes = U('uRes');
    const uTime = U('uTime');
    const uPointer = U('uPointer');

    const reduceMotion = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
    let px = 0.72;
    let py = 0.48;
    let tx = px;
    let ty = py;
    let visible = true;
    let rafId = 0;
    let disposed = false;

    const resize = () => {
      if (disposed) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };

    const drawFrame = (timeMs) => {
      if (disposed) return;
      px += (tx - px) * 0.04;
      py += (ty - py) * 0.04;
      gl.uniform1f(uTime, timeMs / 1000);
      gl.uniform2f(uPointer, px, py);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (now) => {
      rafId = 0;
      if (disposed || !visible || reduceMotion) return;
      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      if (!disposed && visible && !reduceMotion && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      tx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      ty = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
    };

    const handleResize = () => {
      resize();
      if (reduceMotion) drawFrame(12000);
    };

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(handleResize)
        : null;
    if (ro) {
      ro.observe(canvas);
    } else {
      window.addEventListener('resize', handleResize);
    }

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            visible = Boolean(entry?.isIntersecting);
            if (visible) wake();
          })
        : null;
    if (io) {
      io.observe(canvas);
    }

    resize();
    if (reduceMotion) {
      drawFrame(12000);
    } else {
      wake();
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', handleResize);
      io?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      gl.deleteBuffer(buffer);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      gl.deleteProgram(prog);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`absolute inset-0 w-full h-full pointer-events-none z-0 ${className}`}
    />
  );
}
