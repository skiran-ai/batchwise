from django.urls import path
from .views import DraftPurchaseBillView, ReorderSuggestionsView

urlpatterns = [
    path('draft-purchase-bill/', DraftPurchaseBillView.as_view(), name='draft-purchase-bill'),
    path('reorder-suggestions/', ReorderSuggestionsView.as_view(), name='reorder-suggestions'),
]