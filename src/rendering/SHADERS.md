# Optional enhanced rendering

The Options > Shaders toggle is off by default and requires no download or paid service.
When enabled it renders an alpha-tested terrain and creature depth map in a 96-block-wide
region around the player. A soft depth comparison attenuates sunlight as the sun moves;
local block light is not shadowed. The depth pass is skipped at night. Creatures using basic
materials cast and receive these shadows; first-person held items do not.

A half-resolution camera-depth pass supplies a small screen-space contact-occlusion effect
on terrain and basic-material creatures. It darkens nearby overlapping surfaces without a
full-screen bloom pass. It cannot see off-screen objects or infer true indirect illumination,
and is intentionally disabled in the reflection and refraction captures.

The renderer samples nearby exposed water twice per second and captures a half-resolution
mirrored scene above the nearest water plane, plus the scene behind the water from the player
camera. The top surface combines these captures using a Fresnel term and animated ripple
perturbations. These are real scene-based planar reflections and screen-space refraction,
not ray tracing: only one nearby water height is reflected, off-screen refraction is not
available, and underwater or other-height surfaces fall back to normal water shading.
The captures hide water and the first-person item to prevent recursion. No bloom is applied.

These effects add depth and scene-render passes and GPU memory while enabled; disabling the
option restores materials and disposes the render targets. No performance claims are made
without browser profiling. Visual and GPU compatibility should be checked in a real browser.
