/**
 * Site copy, V6. Claims stay within what O'WOW already publishes on owowlabs.ai: no invented metrics, clients,
 * datasets or testimonials. The hero's gloved-hand scene is an illustration of a capture, not recorded data.
 */
export const LINKS = {
  founder: "https://calendly.com/useowow/ds?back=1",
  partner: "https://calendly.com/useowow/vendor",
};

/** O'WOW's own published positioning (owowlabs.ai). */
export const POSITIONING = "Data intelligence for Physical AI";

export const HERO = {
  kicker: POSITIONING,
  title: "Robots learn from what they’re shown.",
  body: "We know what’s worth showing. We capture it from real people doing real work, structure it, and verify it — at global scale.",
  primary: "Talk to a founder",
  secondary: "Become a collection partner",
};

/** The opening's monuments: AI-generated bronze sculptures of real work, with the data a capture would track. */
export const MONUMENT_KEY = {
  title: "Monuments to work",
  note: "Illustrations",
  legend: [
    { mark: "dot", text: "Body and hand joints" },
    { mark: "line", text: "Edges and form" },
  ],
};

/** What the hero's scene shows (an illustration of a capture, not recorded data). */
export const SCENE = {
  task: "Tightening a flange nut",
  legend: [
    { mark: "dot", text: "Hand joints" },
    { mark: "line", text: "Wrist path" },
    { mark: "arc", text: "Nut rotation" },
  ],
  note: "Illustration of a capture",
};

/** Who the data is for (as listed on owowlabs.ai). */
export const FOCUS = ["Humanoid robotics", "World models", "Frontier AI models", "Voice & conversational AI"];

/** Section links in the header. */
export const NAV = [
  { href: "#capture", label: "Capture" },
  { href: "#process", label: "How we work" },
  { href: "#industries", label: "Industries" },
  { href: "#partners", label: "Partners" },
];

/** 02 — why: O'WOW's own framing of the problem. */
export const STATEMENT = {
  kicker: "The problem",
  text: "Physical AI models don’t fail for lack of data hours. They fail because the data they trained on never confronted the states that matter.",
  notes: [
    "Text was already on the internet, waiting to be scraped. The real world isn’t.",
    "Every usable hour has to be captured by someone, somewhere, doing something real. So we don’t scrape. We go and get it.",
  ],
};

/** 03 — one capture, every channel in sync. Track values come from the hero's own animation. */
export const CAPTURE = {
  kicker: "One capture",
  title: "Captured together. Structured together. Verified in layers.",
  body: "What the hands see, the sound of the work, how the wrist turns under load and how firmly it grips — recorded in sync and labelled step by step, so a model learns the whole act, not a slice of it.",
  tracks: {
    steps: { name: "Steps", channel: "labels" },
    sight: { name: "Sight", channel: "egocentric video · depth" },
    sound: { name: "Sound", channel: "speech · contact audio" },
    motion: { name: "Motion", channel: "wrist imu · 6-axis" },
    touch: { name: "Touch", channel: "grip · contact" },
  },
  manifestTitle: "What a delivery holds",
  manifestNote: "Format illustration, not a real dataset",
};

/** Example of how a delivered capture is structured (format illustration, not a real dataset). */
export const MANIFEST = [
  { file: "ego_rgb.mp4", what: "Egocentric video" },
  { file: "depth.exr", what: "Depth, per frame" },
  { file: "tool_pose.json", what: "6DoF tool pose" },
  { file: "audio_contact.wav", what: "Speech and contact audio" },
  { file: "imu_l.csv · imu_r.csv", what: "Both wrists, 6-axis" },
  { file: "grip.csv", what: "Grip and contact events" },
  { file: "labels.json", what: "Task steps and outcomes" },
  { file: "qa_report.pdf", what: "Layered QA sign-off" },
];

/** 04 — how we work. */
export const PROCESS = {
  kicker: "How we work",
  title: "We begin where your model breaks.",
  steps: [
    { n: "01", title: "Start from the failures", body: "We begin where your model breaks — the states its data never confronted." },
    { n: "02", title: "Design the collection", body: "Tasks, places, sensors and coverage, aimed squarely at those gaps." },
    { n: "03", title: "Capture demonstrations", body: "Real people doing real work, in real workplaces, through our partner network." },
    { n: "04", title: "Structure and verify", body: "Every channel synced, labelled and checked in layers before it reaches you." },
    { n: "05", title: "Evaluate toward deployment", body: "Continuous evaluation against the tasks the robot must perform where it’s deployed." },
  ],
};

/** 05 — where the work happens. */
export const INDUSTRIES = {
  kicker: "Where we capture",
  title: "Real work, where it actually happens.",
  list: [
    { n: "01", name: "Manufacturing", line: "Assembly lines, machine tending, and the tool work between them.", tasks: ["Assembly", "Machine tending", "Inspection"] },
    { n: "02", name: "Electronics assembly", line: "Millimetre-scale placement, where a slip is a defect.", tasks: ["Pick & place", "Rework", "Cable routing"] },
    { n: "03", name: "Logistics", line: "Picking, packing, and palletising at the pace of a shift.", tasks: ["Picking", "Packing", "Palletising"] },
    { n: "04", name: "Retail", line: "Restocking, facing, and finding things on crowded shelves.", tasks: ["Restocking", "Facing", "Search"] },
    { n: "05", name: "Hospitality", line: "Turning rooms and carrying trays — care, at speed.", tasks: ["Room turnover", "Tray service", "Linen"] },
    { n: "06", name: "Agriculture", line: "Uneven ground, living plants, and produce that bruises.", tasks: ["Harvest", "Sorting", "Crating"] },
  ],
};

/** 06 — the two ways in. */
export const PARTNERS = {
  kicker: "Work with us",
  teams: {
    label: "For teams building Physical AI",
    title: "Tell us where your model breaks.",
    body: "We design the collection that targets it, capture it from real people doing real work, and deliver it structured and verified.",
    who: ["Physical AI", "World models", "Foundation models", "Audio / voice AI"],
    cta: "Talk to a founder",
  },
  sites: {
    label: "For workplaces",
    title: "The work your people do is what robots need to learn.",
    body: "Become a collection partner and help capture it — real tasks, in your own workplaces.",
    cta: "Become a collection partner",
  },
};

export const CLOSING = "From demonstration to deployment.";
