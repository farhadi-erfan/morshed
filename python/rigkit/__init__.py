"""The package's old name. Drawing code from before (from rigkit import vec,
from rigkit.biped import ...) gets Morshed's own modules."""
import importlib
import pkgutil
import sys

import morshed

for _m in pkgutil.iter_modules(morshed.__path__):
    if _m.name not in ('pictures', 'preview'):  # run on their own, or loaded when asked for
        sys.modules['rigkit.' + _m.name] = importlib.import_module('morshed.' + _m.name)
__path__ = morshed.__path__
sys.modules['rigkit'] = morshed
