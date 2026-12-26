# from .chemistry import ChemistryAdapter
from .fbb import FbbAdapter
from .hcmus_main import HcmusMainAdapter
from .math import MathAdapter
from .mst import MstAdapter
from .fetel import FetelAdapter
from .phys import PhysAdapter
from .environment import EnvironmentAdapter
from .fis import FisAdapter
from .geology import GeologyAdapter


ADAPTERS = {
    "fbb": FbbAdapter,
    "hcmus_main": HcmusMainAdapter,
    "math": MathAdapter,
    "mst": MstAdapter,
    "fetel": FetelAdapter,
    "phys": PhysAdapter,
    "environment": EnvironmentAdapter,
    "fis": FisAdapter,
    "geology": GeologyAdapter,
    # "chemistry": ChemistryAdapter,
}
