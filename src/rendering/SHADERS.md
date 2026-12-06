# Optional enhanced rendering

The Options > Shaders toggle is off by default and requires no download or paid service.
It adds animated water and, where a nearby surface is found, half-resolution planar
reflections and screen-space refraction. The captured effect fades with distance and when
water is discovered or lost, while uncaptured water retains subtle animation. Precipitation
particles are excluded from captures to avoid enlarged reflected rain.

These are not ray tracing: only one sampled water height can be reflected at a time,
off-screen refraction is unavailable, and other-height or underwater surfaces use the
fallback water shading. The unstable shadow-map and screen-space occlusion effects have been
removed; existing voxel lighting remains in use. Captures hide water and the first-person
item to prevent recursion.

Captures add scene-render passes and GPU memory while enabled; disabling the option restores
materials and disposes the render targets. Visual and GPU compatibility should be checked in
a real browser. No performance claims are made without browser profiling.

## Voxel ray shadows

Options > Voxel Ray Shadows is a separate, off-by-default software ray tracer. It traces
sunlight through a 48-block voxel window around the camera, refreshed twice per second.
Only opaque full-cube terrain casts these shadows; opaque terrain receives them. Creatures,
transparent blocks and non-cube blocks do not cast them. Rays are limited to 36 voxel crossings, fade near the window edge,
and may miss distant or unloaded occluders. Changes can take up to half a second to appear.
Torchlight remains unaffected. This is not hardware RTX, ray-traced reflections or global
illumination. The feature adds CPU voxel sampling, a texture upload and per-fragment GPU
work when enabled, independently of water shaders. It needs real-browser visual and
performance testing; no performance claims are made without profiling.
