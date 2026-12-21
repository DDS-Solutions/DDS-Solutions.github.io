"""Build display-only meshes from the local A02 exports (trimesh, numpy, fast-simplification)."""

import json
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Anti-Glare Glass Shroud Tilt Mount" / "A02"
OUTPUT = ROOT / "images" / "models"

# Preserve the silhouette and openings, spending fewer triangles on screw threads.
LIMITS = {
    "Carrier": 3400, "Frame": 1700, "Hood": 1300, "Jaw": 1200,
    "Pivot": 1200, "Lock": 1100, "RiserBolt": 1100,
}


def preview_mesh(name, mesh):
    mesh.merge_vertices(merge_norm=True, digits_vertex=3)
    mesh.update_faces(mesh.nondegenerate_faces() & mesh.unique_faces())
    limit = LIMITS.get(name.split("_")[0], 700)
    if len(mesh.faces) > limit:
        reduced = mesh.simplify_quadric_decimation(face_count=limit)
        # Over-simplifying threads can produce spikes beyond the bolt head.
        if np.max(np.abs(reduced.bounds - mesh.bounds)) > 0.6:
            raise ValueError(f"{name} bounds changed by more than 0.6 mm. Increase its triangle limit.")
        mesh = reduced
    # Keep the export's shared Z-up, millimetre coordinates in tenths of a mm.
    return {
        "vertices": np.rint(mesh.vertices * 10).astype(int).ravel().tolist(),
        "indices": mesh.faces.ravel().tolist(),
    }


def write_preview(filename, data):
    path = OUTPUT / filename
    path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size:,} bytes")


def build(orientation, folder):
    cad = SOURCE / orientation / folder
    scene = trimesh.load_scene(cad / "Adjustable-30.glb")
    parts = {}
    for name, mesh in scene.geometry.items():
        if name.startswith("Tape_"):  # Installation references, not printed parts.
            continue
        parts[name] = preview_mesh(name, mesh)
    write_preview(f"shroud-{orientation.lower()}.json", parts)

    # Only the hood changes shape. Reuse the 30° assembly for the hinged parts.
    hoods = {}
    for angle in (0, 10, 20):
        variant = trimesh.load_scene(cad / f"Adjustable-{angle:02d}.glb")
        hoods[angle] = preview_mesh("Hood", variant.geometry["Hood"])
    return hoods


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_preview("shroud-hoods.json", {
        "portrait": build("Portrait", "CAD/Exchange"),
        "landscape": build("Landscape", "CAD"),
    })
