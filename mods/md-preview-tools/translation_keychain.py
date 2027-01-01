"""The translation provider's own generic-password item in macOS Keychain."""
import ctypes as ct
import hashlib
import sys


def credential(directory, endpoint, *, save=None, remove=False):
    if sys.platform != "darwin":
        raise ValueError("Keychain requires macOS. Choose session-only storage.")
    security = ct.CDLL("/System/Library/Frameworks/Security.framework/Security")
    core = ct.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
    service = b"Pixel Sessions Translation"
    # A different app home or API endpoint must never inherit a saved token.
    account = hashlib.sha256((str(directory.resolve()) + "\0" + endpoint).encode()).hexdigest().encode()
    lookup = (None, len(service), service, len(account), account)
    item = ct.c_void_p()
    data = ct.c_void_p()
    length = ct.c_uint32()
    read = save is None and not remove
    try:
        status = security.SecKeychainFindGenericPassword(
            *lookup, ct.byref(length) if read else None, ct.byref(data) if read else None, ct.byref(item))
        if status == -25300:  # errSecItemNotFound
            if remove:
                return
            if save is None:
                raise ValueError("The saved API key was not found. Enter it again in Settings.")
            value = save.encode()
            status = security.SecKeychainAddGenericPassword(*lookup, len(value), value, None)
        elif status == 0:
            if remove:
                status = security.SecKeychainItemDelete(item)
            elif save is not None:
                value = save.encode()
                status = security.SecKeychainItemModifyAttributesAndData(item, None, len(value), value)
            else:
                return ct.string_at(data, length.value).decode()
        if status:
            raise ValueError("Keychain is unavailable. Unlock it or use session-only storage.")
    finally:
        if data.value:
            security.SecKeychainItemFreeContent(None, data)
        if item.value:
            core.CFRelease(item)
