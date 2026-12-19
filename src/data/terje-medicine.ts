export const medicineCategories = [
  'Illnesses',
  'Injuries',
  'Medicines and prevention',
  'Symptoms and survival',
] as const;

export type MedicineCategory = (typeof medicineCategories)[number];

type MedicineEntry = {
  name: string;
  icon: string;
  category: MedicineCategory;
  signs: string;
  response: string;
  detail?: string;
};

// Player-facing summaries of public Terje defaults. Server overrides can change item effects and enabled systems.
export const medicineEntries: MedicineEntry[] = [
  {
    name: 'Cold, flu and pneumonia',
    icon: 'influenza',
    category: 'Illnesses',
    signs: 'Cold exposure can start a mild illness. Pneumonia drains character health.',
    response: 'Warmth and rest can clear a mild cold. For more advanced illness, match the infection stage with an in-game antibiotic effect of that level or higher.',
    detail: 'Examples: Tetracycline and Amibaktam (level 1), Amoxiclav tablets (level 2), or Imipenem and the Amoxiclav injector (level 3). The tablet and injector have different strengths.',
  },
  {
    name: 'Food poisoning',
    icon: 'poisoning',
    category: 'Illnesses',
    signs: 'Unsafe food or water can cause vomiting, dehydration, and eventually health loss.',
    response: 'Replace lost fluids and check the anti-poison level on the item. Charcoal and Polysorb are level 1, Mesalazine and Metoclopramid are level 2, and Heptral and Stomaproxidal are level 3.',
  },
  {
    name: 'Chemical poisoning',
    icon: 'biohazard',
    category: 'Illnesses',
    signs: 'Gas exposure can cause early coughing. At level 2, coughing and vomiting can also cost blood.',
    response: 'Get out of the contaminated area. Rombiopental, Neirocetal, and the AntiChem Injector are in-game anti-chemical options at levels 1, 2, and 3 respectively.',
    detail: 'Use the right protective gear and monitor the condition of the gas mask filter before re-entering.',
  },
  {
    name: 'Zombie virus',
    icon: 'virusz',
    category: 'Illnesses',
    signs: 'Close contact with infected raises risk, especially if they wound you. Symptoms can arrive well after exposure.',
    response: 'Zivirol is the antidote. It comes in an ampoule and an injector, and taking it can cost health and blood and affect shock.',
    detail: 'Zerivax is the preventive vaccine. A face mask and armor can also reduce exposure risk.',
  },
  {
    name: 'Sepsis',
    icon: 'blood2',
    category: 'Illnesses',
    signs: 'Open or contaminated wounds can lead to ongoing health loss. Dirty hands and supplies increase the risk.',
    response: 'Look for the anti-sepsis effect on Flemoclav or Imipenem ampoules, or on Amoxiclav or Topoisomerase injectors.',
    detail: 'Disinfecting a dressing helps prevent contamination. Check the wound and disease icons separately.',
  },
  {
    name: 'Rabies',
    icon: 'virus',
    category: 'Illnesses',
    signs: 'An infected animal bite can lead to delayed weakness, vomiting, and then rapid health loss.',
    response: 'Treat early. Rabinoline has a level 2 anti-rabies effect. Rifampicin and Rabinucoline are level 3 examples.',
    detail: 'Rabivax is used ahead of exposure.',
  },
  {
    name: 'Scratches, cuts and bleeding',
    icon: 'cut',
    category: 'Injuries',
    signs: 'Scratches and deeper cuts drain blood at different rates. Stronger dressings matter for severe bleeding.',
    response: 'Dress active bleeds. Hemostatic bandages work better on severe wounds than ordinary dressings. Check for a remaining injury after the bleeding slows.',
  },
  {
    name: 'Gunshot and stab wounds',
    icon: 'bullet',
    category: 'Injuries',
    signs: 'Penetrating wounds can keep bleeding after bandaging and can accompany internal injury.',
    response: 'Control active bleeding and inspect the wound once the character is stable. Surgical tools, field kits, IFAKs, and AFAKs have different in-game effectiveness.',
    detail: 'Check whether the kit’s action applies to the injury you see.',
  },
  {
    name: 'Internal organ injury',
    icon: 'organs',
    category: 'Injuries',
    signs: 'An internal injury is a separate condition that can follow penetrating trauma.',
    response: 'Use a surgical option that supports organ injuries. A dressing controls the external bleed, while the organ injury needs its own treatment.',
  },
  {
    name: 'Dressings and surgical sutures',
    icon: 'cut2',
    category: 'Injuries',
    signs: 'Bandaged and sutured wounds can show clean or dirty states.',
    response: 'Check the wound again as it heals and disinfect contaminated areas. Use clean dressings and disinfect hands and surgical tools before treatment.',
  },
  {
    name: 'Hematomas (bruises)',
    icon: 'hematoma',
    category: 'Injuries',
    signs: 'Blunt hits and shots stopped by armor can leave bruises. Multiple bruises can start draining health.',
    response: 'Bruises can fade over time. Viprosal, Capsicum, and Finalgon are ointments that speed recovery.',
  },
  {
    name: 'Concussion',
    icon: 'brain',
    category: 'Injuries',
    signs: 'Head trauma or blasts can blur vision and affect coordination.',
    response: 'Symptoms can subside on their own. Noopept tablets and Neirox ampoules or injectors are in-game concussion treatments.',
  },
  {
    name: 'Tablets, ampoules and injectors',
    icon: 'desinfection',
    category: 'Medicines and prevention',
    signs: 'Tablets are taken directly. Ampoules are used with the in-game syringe, and injectors are disposable.',
    response: 'Check an item’s effects when your recognition perks reveal them. A single item can have different levels for different effects. Clean used syringes before reuse.',
    detail: 'The Workshop update also added separate Terje-model variants of the vanilla tetracycline, charcoal, and painkiller tablets.',
  },
  {
    name: 'Sanitary status and disinfection',
    icon: 'desinfection',
    category: 'Medicines and prevention',
    signs: 'The DayZ 1.30 compatibility update added a configurable hand symbol to show sanitary status. Servers can still use the previous disinfected-hands icon.',
    response: 'Use alcoholic tincture or disinfectant spray to clean hands and medical supplies. The mod guide also documents disinfecting a used syringe with alcohol or boiling it in-game.',
  },
  {
    name: 'Vaccines',
    icon: 'vaccine',
    category: 'Medicines and prevention',
    signs: 'Vaccines are preventive buffs for particular infections.',
    response: 'Vaxicam covers cold and flu for 4 hours, Zerivax covers zombie virus for 2 hours, and Rabivax covers rabies for 4 hours in the published ampoule configs.',
    detail: 'Those durations are upstream defaults. A server can override them.',
  },
  {
    name: 'Hemostasis (slowing blood loss)',
    icon: 'blood3',
    category: 'Medicines and prevention',
    signs: 'Hemostasis changes the rate of bleeding.',
    response: 'Vikasol has a level 1 hemostatic effect. Erytromixelin has a level 3 hemostatic effect and can also help blood regeneration. Dress or treat the source of the bleed.',
  },
  {
    name: 'Blood regeneration',
    icon: 'blood4',
    category: 'Medicines and prevention',
    signs: 'Blood recovery and bleeding control are separate in-game effects.',
    response: 'After controlling blood loss, look for Irovit, Magnesium Sulfate, Erythropoetin, or Erytromixelin for blood recovery.',
  },
  {
    name: 'Medicine and Immunity skills',
    icon: 'mental',
    category: 'Medicines and prevention',
    signs: 'Medicine and Immunity progression requires Terje Skills in addition to Medicine.',
    response: 'Medicine perks cover surgery, item recognition, and diagnostics. Immunity perks cover disease resistance and recovery.',
    detail: 'Stethoscope perks unlock at Medicine levels 5, 15, and 30 by default. They reveal illnesses, then severity, then infections still incubating.',
  },
  {
    name: 'Pain',
    icon: 'pain',
    category: 'Symptoms and survival',
    signs: 'Pain intensity reflects the injury and can fade naturally over time.',
    response: 'Match the pain level in-game. Codeine and Analgin are level 1 examples, Novacaine and Propital are level 2, and morphine or Promidol are level 3 options.',
    detail: 'Pain relief leaves the underlying injury to be treated separately.',
  },
  {
    name: 'Overdose',
    icon: 'poisoning',
    category: 'Symptoms and survival',
    signs: 'Medication can add up to nausea or hallucinations, then blackout or critical health loss at higher stages.',
    response: 'Stop stacking medicines and let the in-game effect wear down. The mod guide lists water as a supportive item.',
    detail: 'Read the item tooltip for its overdose contribution, especially when multiple treatments overlap.',
  },
  {
    name: 'Sleep and exhaustion',
    icon: 'dream',
    category: 'Symptoms and survival',
    signs: 'Yellow fatigue can bring yawning and poor vision, while red fatigue can cause a blackout.',
    response: 'Rest somewhere warm. Sleep can be blocked by freezing conditions, starvation, or more severe illnesses. An in-game sleeping bag can help with warmth.',
    detail: 'Energy drinks can briefly help fatigue. Rest is the main way to recover.',
  },
  {
    name: 'Mental state',
    icon: 'mental',
    category: 'Symptoms and survival',
    signs: 'Infected attacks and psionic areas can strain the character’s mental state and cause panic or hallucinations.',
    response: 'Get away from the stressor. Adepress and Venlafaxine have level 1 effects, Metralindole and Actaparoxetine have level 2 effects, and Amitriptyline and Amfitalicyne have level 3 effects.',
  },
  {
    name: 'Psionic zones',
    icon: 'brain',
    category: 'Symptoms and survival',
    signs: 'Mental effects can get stronger toward the center of a configured psi zone.',
    response: 'Leave if your character’s mental state drops. A PSI helmet can reduce the effect where those zones and equipment are enabled.',
    detail: 'Zone locations, intensity, and equipment settings are server-dependent.',
  },
  {
    name: 'Advanced knockout and revival',
    icon: 'blood4',
    category: 'Symptoms and survival',
    signs: 'The optional coma system is off by default. When enabled, a player who reaches zero health can enter a coma.',
    response: 'The Workshop lists adrenaline and a defibrillator for reviving another player. Current patch notes fix an issue where a dose taken before knockout could revive the same player later.',
  },
];
