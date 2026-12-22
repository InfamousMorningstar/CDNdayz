export const vertexShader = /* glsl */ `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

export const fragmentShader = /* glsl */ `
  varying vec2 at;
  uniform sampler2D hill, glass;
  uniform vec2 shift;
  uniform float current, curb;
  uniform bool portrait;

  void main() {
    // Keep the brickwork locked to the mounts. The view down the hill moves less.
    float distanceMask = portrait
      ? smoothstep(.7, .88, at.y)
      : smoothstep(.484, .68, at.x) * smoothstep(.24, .48, at.y);
    vec3 street = texture2D(hill, at + shift * distanceMask).rgb;
    float ground = 1. - smoothstep(curb - .2, curb, at.y);
    vec3 light = texture2D(glass, at + shift * ground * vec2(.14, -.65)).rgb;
    gl_FragColor = vec4(street + (1. - street) * light * current, 1.);
  }
`;
