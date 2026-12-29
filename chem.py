import json, os, urllib.parse, urllib.request
from collections import Counter
from functools import lru_cache
from itertools import combinations
from math import gcd, lcm
from langgraph.config import get_stream_writer
from rdkit import Chem
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors, rdMolTransforms
from sympy import Matrix

JS = open(os.path.join(os.path.dirname(__file__), "web", "chem.js"), encoding="utf-8").read()
USUAL = {"H3N": "NH3", "ClH": "HCl", "H2O4S": "H2SO4"}

@lru_cache(maxsize=256)
def lookup(name):
    """Get the structure from PubChem instead of the AI's memory."""
    url = ("https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/"
           + urllib.parse.quote(name) + "/property/IsomericSMILES/JSON")
    with urllib.request.urlopen(url, timeout=20) as reply:
        found = json.load(reply)["PropertyTable"]["Properties"][0]
    return next(v for k, v in found.items() if "SMILES" in k)

def build(name):
    smiles = lookup(name.strip().lower())
    if "." in smiles:
        raise ValueError(f"{name} is ionic or has separate parts, which is not supported yet")
    mol = Chem.AddHs(Chem.MolFromSmiles(smiles))
    if mol.GetNumAtoms() > 60 or AllChem.EmbedMolecule(mol, randomSeed=42) != 0:
        raise ValueError(f"Cannot build a 3D shape for {name}")
    if AllChem.MMFFHasAllMoleculeParams(mol):
        AllChem.MMFFOptimizeMolecule(mol, maxIters=2000)
    else:
        AllChem.UFFOptimizeMolecule(mol, maxIters=2000)
    formula = rdMolDescriptors.CalcMolFormula(mol)
    pos = mol.GetConformer().GetPositions()
    flat = Chem.Mol(mol)
    Chem.Kekulize(flat, clearAromaticFlags=True)
    return {"mol": mol, "formula": USUAL.get(formula, formula), "mass": round(Descriptors.MolWt(mol), 3),
            "atoms": [a.GetSymbol() for a in mol.GetAtoms()], "xyz": (pos - pos.mean(axis=0)).round(3).tolist(),
            "bonds": [[b.GetBeginAtomIdx(), b.GetEndAtomIdx(), int(b.GetBondTypeAsDouble())] for b in flat.GetBonds()]}

def angles(mol):
    found = {}
    for atom in mol.GetAtoms():
        for a, b in combinations(atom.GetNeighbors(), 2):
            first, second = sorted([a, b], key=lambda x: x.GetSymbol())
            key = f"{first.GetSymbol()}-{atom.GetSymbol()}-{second.GetSymbol()}"
            found.setdefault(key, round(rdMolTransforms.GetAngleDeg(
                mol.GetConformer(), a.GetIdx(), atom.GetIdx(), b.GetIdx()), 1))
    return dict(list(found.items())[:6])

def balance(species, reactant_count):
    counts = [Counter(s["atoms"]) for s in species]
    table = Matrix([[c[e] * (1 if i < reactant_count else -1) for i, c in enumerate(counts)]
                    for e in sorted(set().union(*counts))])
    answers = table.nullspace()
    if len(answers) != 1:
        raise ValueError("There is no single way to balance this; check the substances")
    v = answers[0] * lcm(*[int(x.q) for x in answers[0]])
    v = -v if v[0] < 0 else v
    if not all(x > 0 for x in v):
        raise ValueError("This reaction cannot be balanced; check the substances")
    common = gcd(*[int(x) for x in v])
    return [int(x) // common for x in v]

def row(species, numbers):
    atoms, bonds, x = [], [], 0.0
    for s, number in zip(species, numbers):
        for _ in range(number):
            xs = [p[0] for p in s["xyz"]]
            shift, base = x - min(xs), len(atoms)
            atoms += [[e, [p[0] + shift, p[1], p[2]]] for e, p in zip(s["atoms"], s["xyz"])]
            bonds += [[i + base, j + base, order] for i, j, order in s["bonds"]]
            x = shift + max(xs) + 2.0
    for atom in atoms:
        atom[1][0] -= (x - 2.0) / 2
    return atoms, bonds

def reaction_data(reactants, products):
    species = [build(n) for n in reactants + products]
    split = len(reactants)
    numbers = balance(species, split)
    if sum(n * len(s["atoms"]) for n, s in zip(numbers, species)) > 300:
        raise ValueError("This reaction has too many atoms to animate")
    start, before = row(species[:split], numbers[:split])
    end, after = row(species[split:], numbers[split:])
    target = {}
    for element in {a[0] for a in start}:
        old = sorted((i for i, a in enumerate(start) if a[0] == element), key=lambda i: start[i][1])
        new = sorted((i for i, a in enumerate(end) if a[0] == element), key=lambda i: end[i][1])
        target.update(zip(new, old))
    atoms = [{"e": a[0], "from": a[1]} for a in start]
    for new, old in target.items():
        atoms[old]["to"] = end[new][1]
    terms = [(str(n) if n > 1 else "") + s["formula"] for n, s in zip(numbers, species)]
    equation = " + ".join(terms[:split]) + " -> " + " + ".join(terms[split:])
    total = Counter(a["e"] for a in atoms)
    title = equation.replace("->", "→") + "   |   atoms on each side: " + ", ".join(f"{e} {n}" for e, n in sorted(total.items()))
    return equation, {"atoms": atoms, "bonds": before,
                      "after": [[target[i], target[j], o] for i, j, o in after], "title": title}

def tools(libs):
    def show(data):
        style = ":root{--bg:#080a0a;--ink:#e8e6dc}body{margin:0;background:var(--bg);color:var(--ink);font:16px system-ui}"
        safe = json.dumps(data).replace("<", "\\u003c")
        get_stream_writer()({"type": "simulation", "data":
            f'<!doctype html><head>{libs}<style>{style}</style></head><body><div id="stage"></div>'
            f'<script>{JS}\nchem({safe})</script></body>'})

    def show_molecule(name: str) -> str:
        """Show an accurate 3D molecule. Give its English chemical name, e.g. 'ethanol'."""
        try:
            m = build(name)
            show({"atoms": [{"e": e, "from": p} for e, p in zip(m["atoms"], m["xyz"])], "bonds": m["bonds"],
                  "title": f'{name}: {m["formula"]}, {m["mass"]} g/mol'})
            return (f'Shown. Formula {m["formula"]}, molar mass {m["mass"]} g/mol, '
                    f'computed (estimated) bond angles in degrees: {angles(m["mol"])}')
        except Exception as error:
            return f"Error: {error}"

    def show_reaction(reactants: list[str], products: list[str]) -> str:
        """Balance and animate a reaction. Give chemical names only, without numbers."""
        try:
            equation, data = reaction_data(reactants, products)
            show(data)
            return (f"Shown. Balanced equation: $\\ce{{{equation}}}$. The movement illustrates that atoms "
                    "are conserved; it is not the real reaction mechanism.")
        except Exception as error:
            return f"Error: {error}"

    return [show_molecule, show_reaction]