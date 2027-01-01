"""What this PC says about its own load, for long jobs that must stay gentle.

The PC has gone off by itself under load. Under a smaller load its main board sometimes holds
the processor at about 16% of its normal speed, to protect itself from heat or a weak power
supply. Windows shows that in one counter, so a long job can notice it and wait.
"""
from __future__ import annotations

import ctypes
import sys
import time

HELD_BACK_BELOW = 50.0                       # percent of the normal speed; a healthy processor shows 90 to 120
COUNTER = r"\Processor Information(_Total)\% Processor Performance"
_AS_NUMBER_ABOVE_100 = 0x00000200 | 0x00008000


class _Value(ctypes.Structure):
    _fields_ = [("status", ctypes.c_uint32), ("number", ctypes.c_double)]


class ProcessorSpeed:
    """The speed of the processor since the last reading, in percent of its normal speed."""

    def __init__(self):
        self._pdh = None
        if sys.platform != "win32":
            return
        pdh, handle = ctypes.WinDLL("pdh"), ctypes.c_void_p
        pdh.PdhOpenQueryW.argtypes = [ctypes.c_wchar_p, handle, ctypes.POINTER(handle)]
        pdh.PdhAddEnglishCounterW.argtypes = [handle, ctypes.c_wchar_p, handle, ctypes.POINTER(handle)]
        pdh.PdhCollectQueryData.argtypes = [handle]
        pdh.PdhGetFormattedCounterValue.argtypes = [handle, ctypes.c_uint32, handle, ctypes.POINTER(_Value)]
        self._query, self._counter = handle(), handle()
        if pdh.PdhOpenQueryW(None, None, ctypes.byref(self._query)) or \
                pdh.PdhAddEnglishCounterW(self._query, COUNTER, None, ctypes.byref(self._counter)) or pdh.PdhCollectQueryData(self._query):
            return
        self._pdh = pdh

    def read(self) -> float | None:
        """None when Windows does not tell it, or when the last reading was a moment ago."""
        value = _Value()
        if self._pdh is None or self._pdh.PdhCollectQueryData(self._query) or \
                self._pdh.PdhGetFormattedCounterValue(self._counter, _AS_NUMBER_ABOVE_100, None, ctypes.byref(value)):
            return None
        return round(value.number, 1) if value.number > 0 else None


def wait_while_held_back(speed, *, most=900.0, step=10.0, sleep=time.sleep) -> float:
    """Wait until the processor runs normally again, at most ``most`` seconds. Returns the seconds waited."""
    waited, value = 0.0, speed.read()
    while value is not None and value < HELD_BACK_BELOW and waited < most:
        sleep(step)
        waited, value = waited + step, speed.read()
    return waited
