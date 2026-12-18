import pathlib
root = pathlib.Path(r"d:\projects\software\framelyt\packages\shared\src")
lines = (root / "research.ts").read_text(encoding="utf-8").splitlines(keepends=True)
print("total lines", len(lines))

HDR = '''import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

'''
# (filename, start1, end1_inclusive, extra_imports)
SEGS = [
    ("core.ts", 14, 166, ""),
    ("source.ts", 167, 237, ""),
    ("finding.ts", 239, 276, ""),
    ("session.ts", 278, 344, 'import { researchPlanDtoSchema } from "./core.js";\nimport { researchSourceSchema } from "./source.js";\nimport { researchFindingSchema } from "./finding.js";\n'),
    ("events.ts", 346, 398, 'import { researchSourceKindSchema } from "./source.js";\n'),
    ("claim.ts", 400, 541, 'import { researchFindingSchema } from "./finding.js";\nimport { researchSourceSchema } from "./source.js";\n'),
    ("actor.ts", 543, 566, 'import { researchSessionStatusSchema } from "./core.js";\nimport type { ResearchSessionStatus } from "./core.js";\n'),
    ("connector.ts", 567, 617, ""),
    ("runtime.ts", 619, 708, 'import { researchLimitsSchema } from "./core.js";\n'),
    ("market.ts", 717, 814, ""),
    ("competitor.ts", 823, 941, ""),
    ("customer.ts", 951, 1048, ""),
    ("opportunity.ts", 1059, 1188, ""),
    ("technical.ts", 1197, 1303, ""),
    ("verification.ts", 1312, 1400, ""),
    ("critic.ts", 1410, 1487, ""),
]
outdir = root / "research"
outdir.mkdir(exist_ok=True)
for name, a, b, extra in SEGS:
    body = "".join(lines[a - 1:b])
    (outdir / name).write_text(HDR + extra + "\n" + body, encoding="utf-8")
    print(name, b - a + 1)

# service interface at end
svc_start = next(i for i, l in enumerate(lines) if "export interface ResearchService" in l)
imports = "".join(lines[1488:])
# gather names: import everything likely needed is hard; use type imports from sibling modules by scanning identifiers
sibling_names = {}
for name, a, b, _ in SEGS:
    body = "".join(lines[a - 1:b])
    import re
    for m in re.finditer(r"export (?:type|interface) (\w+)", body):
        sibling_names[m.group(1)] = name
    for m in re.finditer(r"export const (\w+Schema)", body):
        sibling_names[m.group(1)] = name
used = {n: f for n, f in sibling_names.items() if n in imports}
by_file = {}
for n, f in used.items():
    by_file.setdefault(f, []).append(n)
header = 'import type {\n'
for f in sorted(by_file):
    names = ", ".join(sorted(by_file[f]))
    header += f'  {names},\n'
header += '} from "' + '";\n'
# simpler: per-file import type lines
header = ""
for f in sorted(by_file):
    names = ", ".join(sorted(by_file[f]))
    header += f'import type {{ {names} }} from "./{f[:-3]}.js";\n'
(outdir / "service.ts").write_text(header + "\n" + imports, encoding="utf-8")
print("service.ts from line", svc_start + 1)

barrel = """// Stage 3.5 research contracts, split by domain (3.5.16 groundwork).
// Public surface unchanged: every symbol previously exported from
// "./research.js" is re-exported here from its domain module (<= ~350 lines each).
export * from "./research/core.js";
export * from "./research/source.js";
export * from "./research/finding.js";
export * from "./research/session.js";
export * from "./research/events.js";
export * from "./research/claim.js";
export * from "./research/actor.js";
export * from "./research/connector.js";
export * from "./research/runtime.js";
export * from "./research/market.js";
export * from "./research/competitor.js";
export * from "./research/customer.js";
export * from "./research/opportunity.js";
export * from "./research/technical.js";
export * from "./research/verification.js";
export * from "./research/critic.js";
export * from "./research/service.js";
"""
(root / "research.ts").write_text(barrel, encoding="utf-8")
print("barrel written")
