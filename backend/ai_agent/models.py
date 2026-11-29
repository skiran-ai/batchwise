from django.conf import settings
from django.db import models


class AIUsageLog(models.Model):
    """
    Tracks every AI invoice extraction call per pharmacy workspace
    to enforce daily AI usage caps and prevent unbounded API spend.
    """
    pharmacy = models.ForeignKey(
        'accounts.PharmacyProfile',
        on_delete=models.CASCADE,
        related_name='ai_usage_logs',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    provider_name = models.CharField(max_length=60)
    success = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.pharmacy.store_name} | {self.provider_name} | {self.created_at:%Y-%m-%d %H:%M}"
