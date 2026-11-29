from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import SupplierViewSet, PurchaseBillViewSet

router = DefaultRouter()
router.register(r'suppliers', SupplierViewSet, basename='supplier')
router.register(r'bills', PurchaseBillViewSet, basename='purchase-bill')

urlpatterns = [
    path('', include(router.urls)),
]