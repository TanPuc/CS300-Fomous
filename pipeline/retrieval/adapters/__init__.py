from .chemistry import ChemistryAdapter
from .fbb import FbbAdapter
from .hcmus_main import HcmusMainAdapter


ADAPTERS = {
    "fbb": FbbAdapter,
    "hcmus_main": HcmusMainAdapter,
    "chemistry": ChemistryAdapter,
}
