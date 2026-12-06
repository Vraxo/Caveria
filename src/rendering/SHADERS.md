# Optional enhanced rendering

The Options > Shaders toggle is off by default and requires no download or paid service.
When enabled it renders an alpha-tested terrain depth map in a 96-block-wide region around
the player. A soft depth comparison attenuates skylight as the sun moves; local block light
is not shadowed. The map is skipped at night. Terrain, including cutout foliage, casts these
shadows; creatures and held items do not currently cast or receive them.

Water uses animated procedural surface highlights and a grazing-angle sky-colored tint,
not physical reflections, refraction, or displaced waves. The normal renderer draws the sky
and other entities directly: there is no full-screen bloom or post-processing color conversion.
These effects add a depth pass and GPU work while enabled; turning the option off restores
original materials and disposes the shadow target. No performance claims are made without
browser profiling. Visual and GPU compatibility should be checked in a real browser.
