import json, os, re, urllib.parse, urllib.request
from collections import Counter
from functools import lru_cache
from itertools import combinations
from math import gcd, lcm
from langgraph.config import get_stream_writer
from rdkit import Chem
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors, rdMolTransforms
from sympy import Matrix

JS = open(os.path.join(os.path.dirname(__file__), "web", "chem.js"), encoding="utf-8").read()
USUAL = {"H3N": "NH3", "ClH": "HCl", "H2O4S": "H2SO4", "C2H4O2": "CH3COOH"}

@lru_cache(maxsize=256)
def lookup(name):
    """Get the structure from PubChem instead of the AI's memory."""
    url = ("https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/"
           + urllib.parse.quote(name) + "/property/IsomericSMILES/JSON")
    with urllib.request.urlopen(url, timeout=20) as reply:
        found = json.load(reply)["PropertyTable"]["Properties"][0]
    return next(v for k, v in found.items() if "SMILES" in k)

METALS = {"Li", "Na", "K", "Mg", "Ca", "Ba", "Al", "Zn", "Fe", "Cu", "Ag", "Ni", "Sn", "Pb"}
IONS = {"HO": "OH", "H4N": "NH4", "O4S": "SO4", "O4P": "PO4", "CHO3": "HCO3", "C2H3O2": "CH3COO", "CHO2": "HCOO"}

def ionise(mol):
    """PubChem writes some salts (AgCl, CuCl2) with ordinary bonds: turn those into ions."""
    mol = Chem.RWMol(mol)
    for bond in list(mol.GetBonds()):
        a, b = bond.GetBeginAtom(), bond.GetEndAtom()
        if b.GetSymbol() in METALS:
            a, b = b, a
        if a.GetSymbol() in METALS and b.GetSymbol() in {"O", "S", "F", "Cl", "Br", "I"}:
            order = int(bond.GetBondTypeAsDouble())
            a.SetFormalCharge(a.GetFormalCharge() + order)
            b.SetFormalCharge(b.GetFormalCharge() - order)
            a.SetNoImplicit(True)
            mol.RemoveBond(a.GetIdx(), b.GetIdx())
    Chem.SanitizeMol(mol)
    return mol.GetMol()

def shape(piece, name):
    """3D shape of one molecule or one ion."""
    mol = Chem.AddHs(piece)
    if AllChem.EmbedMolecule(mol, randomSeed=42) != 0:
        raise ValueError(f"Cannot build a 3D shape for {name}")
    if mol.GetNumAtoms() > 1:
        if AllChem.MMFFHasAllMoleculeParams(mol):
            AllChem.MMFFOptimizeMolecule(mol, maxIters=2000)
        else:
            AllChem.UFFOptimizeMolecule(mol, maxIters=2000)
    pos = mol.GetConformer().GetPositions()
    return mol, pos - pos.mean(axis=0)

def formula_of(pieces):
    """NaCl, Ca(OH)2, Na2SO4 instead of alphabetical order."""
    cations, anions, neutral = Counter(), Counter(), Counter()
    for mol, _ in pieces:
        raw = re.sub(r"[+-]\d*$", "", rdMolDescriptors.CalcMolFormula(mol))
        charge = Chem.GetFormalCharge(mol)
        group = cations if charge > 0 else anions if charge < 0 else neutral
        group[IONS.get(raw, USUAL.get(raw, raw))] += 1
    def part(f, n):
        if n == 1:
            return f
        single = re.fullmatch(r"[A-Z][a-z]?", f)
        return f"{f}{n}" if single else f"({f}){n}"
    front = [a for a in anions if a in ("CH3COO", "HCOO")]  # written CH3COONa
    salt = "".join(part(f, anions[f]) for f in front)
    salt += "".join(part(f, n) for f, n in cations.items())
    salt += "".join(part(f, n) for f, n in anions.items() if f not in front)
    water = [(str(n) if n > 1 else "") + f for f, n in neutral.items()]
    return "·".join(([salt] if salt else []) + water)

def build(name):
    smiles = lookup(name.strip().lower())
    pieces = list(Chem.GetMolFrags(ionise(Chem.MolFromSmiles(smiles)), asMols=True))
    # alternate positive and negative so that opposite charges sit together
    plus = [m for m in pieces if Chem.GetFormalCharge(m) > 0]
    other = [m for m in pieces if Chem.GetFormalCharge(m) <= 0]
    ordered = [m for i in range(max(len(plus), len(other))) for m in plus[i:i + 1] + other[i:i + 1]]
    if sum(Chem.AddHs(m).GetNumAtoms() for m in ordered) > 60:
        raise ValueError(f"{name} is too big to show")
    built = [shape(m, name) for m in ordered]
    atoms, xyz, bonds, charges, parts, x = [], [], [], [], [], 0.0
    for mol, pos in built:
        base = len(atoms)
        shift = x - pos[:, 0].min()
        xyz += (pos + [shift, 0, 0]).tolist()
        x = shift + pos[:, 0].max() + 1.6
        atoms += [a.GetSymbol() for a in mol.GetAtoms()]
        charges += [a.GetFormalCharge() for a in mol.GetAtoms()]
        flat = Chem.Mol(mol)
        Chem.Kekulize(flat, clearAromaticFlags=True)
        bonds += [[b.GetBeginAtomIdx() + base, b.GetEndAtomIdx() + base, int(b.GetBondTypeAsDouble())]
                  for b in flat.GetBonds()]
        parts.append((mol, base))
    mid = [sum(p[k] for p in xyz) / len(xyz) for k in range(3)]
    xyz = [[round(float(p[k] - mid[k]), 3) for k in range(3)] for p in xyz]
    ionic = any(charges) and len(built) > 1
    return {"mols": [m for m, _ in built], "parts": parts, "ionic": ionic, "formula": formula_of(built),
            "mass": round(sum(Descriptors.MolWt(m) for m, _ in built), 3),
            "atoms": atoms, "xyz": xyz, "bonds": bonds, "charges": charges}

def angles(mols):
    found = {}
    for mol in mols:
        for atom in mol.GetAtoms():
            for a, b in combinations(atom.GetNeighbors(), 2):
                first, second = sorted([a, b], key=lambda x: x.GetSymbol())
                key = f"{first.GetSymbol()}-{atom.GetSymbol()}-{second.GetSymbol()}"
                found.setdefault(key, round(rdMolTransforms.GetAngleDeg(
                    mol.GetConformer(), a.GetIdx(), atom.GetIdx(), b.GetIdx()), 1))
    return dict(list(found.items())[:6])

def cores(species, numbers):
    """Groups such as SO4, NO3 or CH3COO: (shape key, atom numbers in matching order)."""
    found, base = [], 0
    for s, number in zip(species, numbers):
        for _ in range(number):
            for mol, offset in s["parts"]:
                heavy = [a for a in mol.GetAtoms() if a.GetSymbol() != "H"]
                if len(heavy) < 3:
                    continue
                skeleton, new = Chem.RWMol(), {}
                for a in heavy:
                    atom = Chem.Atom(a.GetSymbol())
                    atom.SetNoImplicit(True)
                    new[a.GetIdx()] = skeleton.AddAtom(atom)
                for b in mol.GetBonds():
                    i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
                    if i in new and j in new:
                        skeleton.AddBond(new[i], new[j], Chem.BondType.SINGLE)
                skeleton.UpdatePropertyCache(strict=False)
                Chem.FastFindRings(skeleton)
                ranks = list(Chem.CanonicalRankAtoms(skeleton))
                order = sorted(heavy, key=lambda a: ranks[new[a.GetIdx()]])
                ids = [a.GetIdx() for a in order]
                ids += [n.GetIdx() for a in order if a.GetSymbol() == "C"
                        for n in a.GetNeighbors() if n.GetSymbol() == "H"]
                symbols = "".join(mol.GetAtomWithIdx(i).GetSymbol() for i in ids)
                found.append(((Chem.MolToSmiles(skeleton), symbols), [base + offset + i for i in ids]))
            base += len(s["atoms"])
    return found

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
            x = shift + max(xs) + 3.0
    for atom in atoms:
        atom[1][0] -= (x - 3.0) / 2
    return atoms, bonds

def reaction_data(reactants, products):
    species = [build(n) for n in reactants + products]
    split = len(reactants)
    numbers = balance(species, split)
    if sum(n * len(s["atoms"]) for n, s in zip(numbers, species)) > 300:
        raise ValueError("This reaction has too many atoms to animate")
    start, before = row(species[:split], numbers[:split])
    end, after = row(species[split:], numbers[split:])
    target, group = {}, {}
    waiting = cores(species[split:], numbers[split:])
    for key, old in cores(species[:split], numbers[:split]):
        match = next((w for w in waiting if w[0] == key), None)
        if match:
            waiting.remove(match)
            target.update(zip(match[1], old))
            group.update({i: old[0] for i in old})
    used = set(target.values())
    for element in {a[0] for a in start}:
        old = sorted((i for i, a in enumerate(start) if a[0] == element and i not in used), key=lambda i: start[i][1])
        new = sorted((i for i, a in enumerate(end) if a[0] == element and i not in target), key=lambda i: end[i][1])
        target.update(zip(new, old))
    charge = [[q for s, n in zip(part, count) for _ in range(n) for q in s["charges"]]
              for part, count in ((species[:split], numbers[:split]), (species[split:], numbers[split:]))]
    atoms = [{"e": a[0], "from": a[1], "q": q, "g": group.get(i)} for i, (a, q) in enumerate(zip(start, charge[0]))]
    for new, old in target.items():
        atoms[old]["to"] = end[new][1]
        atoms[old]["q2"] = charge[1][new]
    before = [[i, j, o, i in group and group.get(i) == group.get(j)] for i, j, o in before]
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
            note = " (one formula unit; the solid repeats this in a lattice)" if m["ionic"] else ""
            show({"atoms": [{"e": e, "from": p, "q": q} for e, p, q in zip(m["atoms"], m["xyz"], m["charges"])],
                  "bonds": m["bonds"], "title": f'{name}: {m["formula"]}, {m["mass"]} g/mol{note}'})
            return (f'Shown. Formula {m["formula"]}, molar mass {m["mass"]} g/mol, '
                    f'computed (estimated) bond angles in degrees: {angles(m["mols"])}'
                    + ('. It is ionic: the ions attract each other and have no bond stick between them.'
                       if m["ionic"] else ''))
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