# A prop: one part, "body", standing on its base. Add Parts inside it (a lid, a
# handle) to move them on their own; morshed draws it again when this is saved.
#
#   python3 draw.py [--preview] [--parts]
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '__KIT_PYTHON__'))
from morshed import Character, Part  # noqa: E402
from morshed.vec import fill, picture  # noqa: E402

W, H = __W__, __H__          # its size on the drawing stage (700 x 1000)
X, Y = 350 - W / 2, 900 - H  # standing at (350, 900)
SCALE = 0.2

ART = __ART__

prop = Character('__NAME__', box=(W * SCALE + 16, H * SCALE + 16), scale=SCALE, stage=(700, 1000))
prop.view('front', Part('body', (350, 900), [ART]), feet=(350, 900)__REF__)
prop.run()
