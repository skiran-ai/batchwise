from rest_framework import permissions
from .models import User


class IsPharmacyMember(permissions.BasePermission):
    """Requires an authenticated user assigned to an active Pharmacy workspace."""
    message = "User account is not linked to a pharmacy workspace."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and getattr(request.user, 'pharmacy_id', None) is not None
        )


class BaseRolePermission(IsPharmacyMember):
    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        return request.user.role in self.allowed_roles


class IsAdminRole(BaseRolePermission):
    allowed_roles = (User.Role.ADMIN,)
    message = "Only the Store Admin / Owner is authorized for this action."


class IsPharmacistOrAdmin(BaseRolePermission):
    allowed_roles = (User.Role.ADMIN, User.Role.PHARMACIST)
    message = "Only a Registered Pharmacist or Admin is authorized for this action."


class IsBillingStaff(BaseRolePermission):
    allowed_roles = (User.Role.ADMIN, User.Role.PHARMACIST, User.Role.COUNTER_STAFF)
    message = "Inventory Staff cannot operate Counter POS billing."


class IsInventoryStaff(BaseRolePermission):
    allowed_roles = (User.Role.ADMIN, User.Role.PHARMACIST, User.Role.INVENTORY_STAFF)
    message = "Counter Staff cannot manage stock batches or supplier purchases."
