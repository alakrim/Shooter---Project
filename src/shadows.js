import * as T from 'three'

// Every lit pixel on the ridge asks the sun's shadow map how dark it is, so
// this is the most repeated line of code in the game. Three's soft filter
// takes sixteen samples. The mist blurs those edges anyway: four samples a
// texel and a half apart, blended, look the same. Surfaces turned away from
// the sun are dark already and need not ask at all.
const chunk = T.ShaderChunk
const from = chunk.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'),
  to = chunk.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', from)
if (from > 0 && to > from)
  chunk.shadowmap_pars_fragment =
    chunk.shadowmap_pars_fragment.slice(0, from) +
    `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
      vec2 texel = 1.6 / shadowMapSize;
      vec2 cell = shadowCoord.xy / texel - .5, f = smoothstep( 0., 1., fract( cell ) );
      vec2 uv = ( floor( cell ) + .5 ) * texel;
      shadow = mix(
        mix( texture2DCompare( shadowMap, uv, shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( texel.x, 0. ), shadowCoord.z ), f.x ),
        mix( texture2DCompare( shadowMap, uv + vec2( 0., texel.y ), shadowCoord.z ), texture2DCompare( shadowMap, uv + texel, shadowCoord.z ), f.x ),
        f.y );
    ` +
    chunk.shadowmap_pars_fragment.slice(to)
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(
  /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap/g,
  'directLight.color *= ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( directionalShadowMap',
)
