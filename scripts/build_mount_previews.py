"""Build display-only meshes from the local A02 exports (trimesh, numpy, fast-simplification)."""

import json
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Anti-Glare Glass Shroud Tilt Mount" / "A02"
OUTPUT = ROOT / "images" / "models"

# Preserve the silhouette and openings, spending fewer triangles on screw threads.
LIMITS = {"Carrier": 3400, "Frame": 1700, "Hood": 1300, "Jaw": 1200, "Pivot": 1200}


def build(orientation, folder):
    scene = trimesh.load_scene(SOURCE / orientation / folder / "Adjustable-30.glb")
    parts = {}
    for name, mesh in scene.geometry.items():
        if name.startswith("Tape_"):  # Installation references, not printed parts.
            continue
        mesh.merge_vertices(merge_norm=True, digits_vertex=3)
        mesh.update_faces(mesh.nondegenerate_faces() & mesh.unique_faces())
        limit = LIMITS.get(name.split("_")[0], 700)
        if len(mesh.faces) > limit:
            mesh = mesh.simplify_quadric_decimation(face_count=limit)
        # Keep the export's shared Z-up, millimetre coordinates in tenths of a mm.
        parts[name] = {
            "vertices": np.rint(mesh.vertices * 10).astype(int).ravel().tolist(),
            "indices": mesh.faces.ravel().tolist(),
        }
    path = OUTPUT / f"shroud-{orientation.lower()}.json"
    path.write_text(json.dumps(parts, separators=(",", ":")), encoding="utf-8")
    print(f"{path.name}: {len(parts)} parts, {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    build("Portrait", "CAD/Exchange")
    build("Landscape", "CAD")
