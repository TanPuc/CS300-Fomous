# from .chemistry import ChemistryAdapter
from .fbb import FbbAdapter
from .hcmus_main import HcmusMainAdapter
from .math import MathAdapter
from .mst import MstAdapter
from .fetel import FetelAdapter
from .phys import PhysAdapter


ADAPTERS = {
    "fbb": FbbAdapter,
    "hcmus_main": HcmusMainAdapter,
    "math": MathAdapter,
    "mst": MstAdapter,
    "fetel": FetelAdapter,
    "phys": PhysAdapter,
    # "chemistry": ChemistryAdapter,
}
