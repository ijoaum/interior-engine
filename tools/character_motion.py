"""Retarget the Mesh2Motion CC0 animation references to the game rig.

Source: https://github.com/Mesh2Motion/mesh2motion-app
"""

from bisect import bisect_right
from math import degrees
from pathlib import Path

from io_scene_gltf2.io.imp.gltf2_io_binary import BinaryData
from io_scene_gltf2.io.imp.gltf2_io_gltf import glTFImporter
from mathutils import Quaternion, Vector


MOTION_DIR = Path(__file__).resolve().parents[1] / "exports" / "character" / "motion"


def quaternion(xyzw):
    x, y, z, w = xyzw
    return Quaternion((w, x, y, z)).normalized()


class ReferenceClip:
    def __init__(self, filename):
        # Blender 5.2's bundled reader handles EXT_meshopt_compression and
        # normalized quaternion accessors without creating scene datablocks.
        self.reader = glTFImporter(str(MOTION_DIR / filename), {"import_user_extensions": []})
        self.reader.read()
        self.reader.checks()
        data = self.reader.data
        animation, = data.animations
        self.duration = max(data.accessors[s.input].max[0] for s in animation.samplers)
        self.nodes = {node.name: node for node in data.nodes}
        self.parents = {
            data.nodes[child].name: node.name
            for node in data.nodes
            for child in (node.children or [])
        }
        self.samplers = {
            (data.nodes[ch.target.node].name, ch.target.path): animation.samplers[ch.sampler]
            for ch in animation.channels
        }
        self.tracks = {}

    def rest_orientation(self, node):
        if node is None:
            return Quaternion()
        local = quaternion(self.nodes[node].rotation or (0, 0, 0, 1))
        return self.rest_orientation(self.parents.get(node)) @ local

    def sample(self, node, path, phase):
        key = (node, path)
        if key not in self.tracks:
            sampler = self.samplers[key]
            times = BinaryData.get_data_from_accessor(self.reader, sampler.input, cache=True)
            values = BinaryData.get_data_from_accessor(self.reader, sampler.output, cache=True)
            convert = quaternion if path == "rotation" else Vector
            self.tracks[key] = (
                [row[0] for row in times], [convert(row) for row in values], sampler.interpolation
            )
        times, values, interpolation = self.tracks[key]
        time = phase * self.duration
        high = bisect_right(times, time)
        if high == 0:
            return values[0]
        if high == len(times) or interpolation == "STEP":
            return values[high - 1]
        if interpolation not in (None, "LINEAR"):
            raise ValueError(f"Unsupported interpolation for {node} {path}: {interpolation}")
        low = high - 1
        alpha = (time - times[low]) / (times[high] - times[low])
        if path == "rotation":
            return values[low].slerp(values[high], alpha)
        return values[low].lerp(values[high], alpha)

    def rotation_curve(self, *chain):
        # Collapse consecutive source joints into one rotation in the target's
        # upright XYZ basis (+Y up, +Z forward), cancelling the source bind axes.
        parent = self.parents.get(chain[0])
        basis = self.rest_orientation(parent)
        inverse_basis = basis.inverted()

        def orientation(phase):
            result = Quaternion()
            for node in chain:
                result = result @ self.sample(node, "rotation", phase)
            return result

        initial_inverse = orientation(0).inverted()

        def angles(phase):
            delta = basis @ orientation(phase) @ initial_inverse @ inverse_basis
            return Vector(tuple(degrees(value) for value in delta.to_euler("XYZ")))

        return centered_loop(angles)


def centered_loop(sample):
    """Remove endpoint drift and static pose bias before adding motion to a clip."""
    drift = sample(1) - sample(0)

    def closed(phase):
        return sample(phase) - drift * phase

    mean = sum((closed(step / 48) for step in range(48)), Vector((0, 0, 0))) / 48
    return lambda phase: closed(phase % 1) - mean


def shoulder_angles(pose, curve, phase, suffix, side, gain):
    pitch, yaw, roll = curve(phase) * gain
    pose.update({
        "b" + suffix: pitch,
        "g" + suffix: side * yaw,
        "o" + suffix: side * roll,
    })


def idle_layer():
    clip = ReferenceClip("idle-subtle.glb")
    right = clip.rotation_curve("clavicle_r", "upperarm_r")
    left = clip.rotation_curve("clavicle_l", "upperarm_l")
    translate = clip.rest_orientation(clip.parents["pelvis"])
    breathing = centered_loop(lambda phase: translate @ clip.sample("pelvis", "translation", phase))

    def layer(phase):
        # The source spine and head are static. Drive breathing and head
        # compensation from measured vertical and lateral displacement.
        lateral, vertical, _ = breathing(phase)
        pitch = degrees(vertical / 0.24)
        roll = degrees(-lateral / 0.28)
        pose = dict(t=pitch, tz=roll, k=-0.55 * pitch, kz=-0.75 * roll)
        shoulder_angles(pose, right, phase, "E", -1, 0.55)
        shoulder_angles(pose, left, phase, "D", 1, 0.55)
        return pose

    return layer


def walking_layer():
    clip = ReferenceClip("walk-relaxed.glb")
    chest = clip.rotation_curve("spine_01", "spine_02", "spine_03")
    head = clip.rotation_curve("neck_01", "head")
    right = clip.rotation_curve("clavicle_r", "upperarm_r")
    left = clip.rotation_curve("clavicle_l", "upperarm_l")

    def layer(phase):
        # The source's negative-X foot reaches forward contact halfway
        # through its cycle. The game's corresponding contact is at phase 0.
        source = (phase + 0.5) % 1
        tx, ty, tz = chest(source)
        hx, hy, hz = head(source)
        # The game pelvis leads with the opposite yaw sign. Adapt the source
        # yaw to retain counterrotation relative to the authored pelvis.
        pose = dict(t=0.55 * tx, ty=-0.55 * ty, tz=0.55 * tz,
                    k=0.65 * hx, ky=-0.65 * hy, kz=0.65 * hz)
        shoulder_angles(pose, right, source, "E", -1, 0.5)
        shoulder_angles(pose, left, source, "D", 1, 0.5)
        return pose

    return layer
