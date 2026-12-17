/**
 * The hall's scroll timeline (0 -> 1 across the pinned section), shared by the 3D camera and the captions.
 * Kept free of three.js so the page can lay out its text before the 3D code loads.
 */
export const T = {
  /** the title over the temple front */
  intro: [0, 0.085] as const,
  /** the moment each industry plate faces you, in the gallery */
  frames: [0, 1, 2, 3, 4, 5].map((i) => 0.17 + i * 0.075),
  frameHalf: 0.032,
  /** under the dome: the arm turns to you */
  arm: [0.63, 0.79] as const,
  /** looking up through the oculus */
  dome: [0.87, 1] as const,
};
