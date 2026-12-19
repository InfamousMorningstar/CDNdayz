import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  Bed,
  Box,
  Coffee,
  CloudRain,
  Flame,
  Hammer,
  Lamp,
  LampDesk,
  Layers,
  Lightbulb,
  Package,
  Refrigerator,
  Sofa,
  Sprout,
  Sun,
  Table,
  Trash2,
  Wrench,
  Youtube,
  ExternalLink,
} from 'lucide-react';

type BoomCategory =
  | 'Base Kit'
  | 'Furniture'
  | 'Storage'
  | 'Utility / Mechanics'
  | 'Lighting'
  | 'Power';

type BoomEntry = {
  name: string;
  icon: typeof Hammer;
  category: BoomCategory;
  recipe: string;
  tool?: string;
  notes: string;
};

// All crafting data below is sourced from BoomLay's own pinned "Crafting" guide and the
// mod's Steam Workshop description. See the Sources & Citations section at the bottom.
const entries: BoomEntry[] = [
  {
    name: 'Wooden Pallet',
    icon: Layers,
    category: 'Base Kit',
    recipe: 'Planks + Nails',
    notes:
      'The core building block of the whole mod. Pallets can be found in the world or crafted, and can be broken back down into Planks and Nails. Almost every Kit is built around pallets.',
  },
  {
    name: 'Furniture Kit (Base)',
    icon: Hammer,
    category: 'Base Kit',
    recipe: '1 Wooden Pallet + 5 Planks',
    notes:
      'Crafts the basic Kits: Table Kit, Cabinet Kit, Bed Kit, Sofa Kit, Box Kit and Special Kit. Each Kit has "pallet slots" — the number of pallets you load decides which Thing you can place.',
  },
  {
    name: 'Table Kit',
    icon: Table,
    category: 'Furniture',
    recipe: '1 Pallet = Small table · 2 Pallets = Medium table · 3 Pallets = Large table',
    notes: 'Add pallets to the Kit to scale the table size you can place.',
  },
  {
    name: 'Bed Kit',
    icon: Bed,
    category: 'Furniture',
    recipe: '3 Pallets = Small bed · 4 Pallets = Large bed',
    notes: 'A simple sleeping/decor furniture piece.',
  },
  {
    name: 'Sofa Kit',
    icon: Sofa,
    category: 'Furniture',
    recipe: '2 Pallets = Small sofa · 3 Pallets = Medium sofa · 4 Pallets = Large sofa',
    notes:
      'BoomLay flagged the original Sofa Kit as bugged in the crafting guide. A community fix mod and a separate sofas mod have since been shared in the comments — check with your server owner before relying on it.',
  },
  {
    name: 'Cabinet Kit',
    icon: Archive,
    category: 'Storage',
    recipe:
      '1 Pallet = Pallet Shelf (holds up to 3 wooden crates) · 2 Pallets = Gun Cabinet · 3 Pallets = Medium Cabinet · 4 Pallets = Large Cabinet',
    notes:
      'The Medium Cabinet needs an Old Wooden Crate, crafted from 10 Planks + 16 Nails. Great for organized storage.',
  },
  {
    name: 'Box Kit',
    icon: Box,
    category: 'Storage',
    recipe: 'Insert Pallet Frames (max 4) — each Frame = 4 Planks + 24 Nails',
    notes:
      'Instead of pallet slots, the Box Kit uses pallet frames. The more frames you add, the bigger the storage box you can place.',
  },
  {
    name: 'Special Kit',
    icon: Wrench,
    category: 'Utility / Mechanics',
    recipe:
      '2 Pallets = Trashcan · 3 Pallets = Workbench · 5 Pallets = Greenhouse · 4 Fabric = Log Storage Place',
    notes:
      'The Workbench unlocks advanced crafting (fridge, lamps, repair bench, etc.). "Fabric" is the beige Tarp item, per the mod author and community.',
  },
  {
    name: 'Stove Kit',
    icon: Flame,
    category: 'Utility / Mechanics',
    recipe: 'Empty Barrel + Hacksaw, then fill the material slot with 10 Metal Sheets',
    notes:
      'Places an indoor stove. Note: other mods that override metal-plate/sheet slots (e.g. BBP, Cabin) can break this recipe.',
  },
  {
    name: 'Rain Collector Kit',
    icon: CloudRain,
    category: 'Utility / Mechanics',
    recipe: 'Wooden Pallet + 4 Metal Sheets, then fill the material slot with 4 Fabric',
    notes: 'A working rain collector for gathering water at your base.',
  },
  {
    name: 'Old Fridge',
    icon: Refrigerator,
    category: 'Utility / Mechanics',
    recipe: '10 Metal Plates + 1 Metal Wire + 1 Electronic Repair Kit',
    tool: 'Screwdriver — crafted on the Workbench',
    notes:
      'A working fridge that increases food hold time (3x longer by default, configurable). Does not currently need power.',
  },
  {
    name: 'Repair Bench',
    icon: Wrench,
    category: 'Utility / Mechanics',
    recipe: '10 Metal Plates + 10 Wooden Planks + 30 Nails',
    tool: 'Screwdriver — crafted on the Workbench',
    notes:
      'A repair booster. Add repair kits to the bench and hold the damaged item to repair faster, repair to pristine, and make attached repair kits last longer.',
  },
  {
    name: 'Coffee Machine',
    icon: Coffee,
    category: 'Utility / Mechanics',
    recipe: '10 Metal Plates + 1 Metal Wire + 1 Electronic Repair Kit',
    tool: 'Blowtorch — crafted on the Workbench',
    notes:
      'A retro coffee machine. Add a bag of coffee beans and fill with water. Does not need to be powered.',
  },
  {
    name: 'Firewood Storage Place',
    icon: Package,
    category: 'Storage',
    recipe: '4 Metal Plates',
    tool: 'Blowtorch — crafted on the Workbench',
    notes: 'A small storage spot for firewood, wooden sticks and bits to keep a cozy fire going.',
  },
  {
    name: 'Greenhouse',
    icon: Sprout,
    category: 'Utility / Mechanics',
    recipe: 'Special Kit loaded with 5 Pallets',
    notes:
      'To dismantle the greenhouse you must stand inside it and aim at the middle with a tool in hand.',
  },
  {
    name: 'Trashcan',
    icon: Trash2,
    category: 'Utility / Mechanics',
    recipe: 'Special Kit loaded with 2 Pallets',
    notes: 'A simple trashcan for clearing unwanted items.',
  },
  {
    name: 'Small Spotlight',
    icon: Lightbulb,
    category: 'Lighting',
    recipe: '1 Metal Plate + 1 Metal Wire + 25% of an Electronic Repair Kit',
    tool: 'Screwdriver — crafted on the Workbench',
    notes:
      'Powered by a 9V Battery and placed on the ground. Works in artificial darkness areas like bunkers.',
  },
  {
    name: 'Desk Lamp',
    icon: LampDesk,
    category: 'Lighting',
    recipe: '1 Metal Plate + 3 Wooden Planks + 25% of an Electronic Repair Kit',
    tool: 'Screwdriver — crafted on the Workbench',
    notes: 'The lamp head position can be changed. Also works in artificial darkness.',
  },
  {
    name: 'Floor Lamp',
    icon: Lamp,
    category: 'Lighting',
    recipe: '1 Metal Pipe + 1 Metal Wire + 2 Wooden Planks + 25% of an Electronic Repair Kit',
    tool: 'Screwdriver — crafted on the Workbench',
    notes:
      'An all-around light that must be powered externally (generator or truck battery + wire). Disabled in artificial darkness for performance.',
  },
  {
    name: 'Solar Panel',
    icon: Sun,
    category: 'Power',
    recipe: '10 Metal Plates + 1 Metal Wire + 1 Electronic Repair Kit',
    tool: 'Blowtorch — crafted on the Workbench',
    notes: 'Requires a truck battery to work. Turn it on to charge the battery during daytime.',
  },
];


export function BoomlayWiki() {
  return (
    <>
      <p className="manual-summary">
        <strong>BoomLay&apos;s Things</strong> adds craftable furniture, storage and working utility objects (fridge, rain collector,
        repair bench, lamps, solar panel and more), almost all built around a <strong>Wooden Pallet</strong>.
        Server owners can enable or disable crafting, so some recipes may be unavailable on your server.
      </p>

      <div className="manual-entries">
        {entries.map((entry) => {
          const Icon = entry.icon;

          return (
            <article key={entry.name} className="manual-entry">
              <header>
                <span className="manual-entry-icon"><Icon size={23} aria-hidden="true" /></span>
                <div>
                  <h3>{entry.name}</h3>
                  <p>{entry.category}</p>
                </div>
              </header>
              <dl>
                <div><dt>Recipe</dt><dd>{entry.recipe}</dd></div>
                {entry.tool && <div><dt>Tool</dt><dd>{entry.tool}</dd></div>}
                <div><dt>Notes</dt><dd>{entry.notes}</dd></div>
              </dl>
            </article>
          );
        })}
      </div>


      <aside className="manual-note">
        <div className="flex items-start gap-3">
          <Hammer className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
          <div className="space-y-2 text-sm">
            <h3 className="text-base sm:text-lg font-semibold tracking-tight">Dismantling &amp; non-craftable items</h3>
            <p>
              <span className="font-semibold">Pallets</span> dismantle with a Hatchet, Wood Axe, Firefighter Axe,
              Crowbar or Pickaxe — default yield is 6 Planks and 20 Nails.
            </p>
            <p>
              <span className="font-semibold">Furniture</span> dismantles with a Screwdriver or Pliers by default
              (server owners can change the allowed tools). If crafting is enabled you always get the Kit back; whether
              materials return depends on server settings.
            </p>
            <p>
              <span className="font-semibold">Not craftable:</span> indoor plants, paintings and carpets are decorative
              items only.
            </p>
          </div>
        </div>
      </aside>

      {/* Sources & Citations */}
      <aside className="manual-note">
        <div className="flex items-start gap-3">
          <ExternalLink className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
          <div className="space-y-3 text-sm w-full">
            <h3 className="text-base sm:text-lg font-semibold tracking-tight">Sources &amp; citations</h3>
            <p>All crafting recipes and item details above are taken directly from the mod author&apos;s own pages:</p>
            <ul className="space-y-2 list-none">
              <li className="flex items-start gap-2">
                <ExternalLink className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                <span>
                  BoomLay — <span className="font-semibold">&ldquo;BoomLay&apos;s Things&rdquo;</span> Steam Workshop page (mod description, dismantling &amp; non-craftable items):{' '}
                  <Link
                    className="text-amber-600 dark:text-amber-400 hover:underline break-all"
                    href="https://steamcommunity.com/sharedfiles/filedetails/?id=2860643107"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    steamcommunity.com/sharedfiles/filedetails/?id=2860643107
                  </Link>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ExternalLink className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                <span>
                  BoomLay — pinned <span className="font-semibold">&ldquo;Crafting&rdquo;</span> guide (full recipe list):{' '}
                  <Link
                    className="text-amber-600 dark:text-amber-400 hover:underline break-all"
                    href="https://steamcommunity.com/workshop/filedetails/discussion/2860643107/6682809959401948513/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    steamcommunity.com/workshop/filedetails/discussion/2860643107/6682809959401948513/
                  </Link>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ExternalLink className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                <span>
                  BoomLay — <span className="font-semibold">Config Guide</span> for server owners:{' '}
                  <Link
                    className="text-amber-600 dark:text-amber-400 hover:underline break-all"
                    href="https://steamcommunity.com/workshop/filedetails/discussion/2860643107/3735205021140241792/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    steamcommunity.com/workshop/filedetails/discussion/2860643107/3735205021140241792/
                  </Link>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Youtube className="w-4 h-4 mt-0.5 shrink-0 text-red-500" />
                <span>
                  Community video walkthroughs of the mod can be found by searching{' '}
                  <Link
                    className="text-amber-600 dark:text-amber-400 hover:underline break-all"
                    href="https://www.youtube.com/results?search_query=BoomLay%27s+Things+DayZ"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    &ldquo;BoomLay&apos;s Things DayZ&rdquo; on YouTube
                  </Link>
                  . Those videos belong to their respective creators.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </aside>

      {/* Legal disclaimer */}
      <aside className="manual-note">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
          <p className="text-xs leading-relaxed">
            Community-made reference only. <strong>BoomLay&apos;s Things</strong> is created by{' '}
            <strong>BoomLay</strong> and licensed under{' '}
            <Link
              className="text-amber-600 dark:text-amber-400 hover:underline"
              href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-NC-SA 4.0
            </Link>
            . CDN is not affiliated with BoomLay, Bohemia Interactive, or DayZ; all trademarks and assets belong to their
            respective owners. Rights holders can contact the CDN admin team for changes or removal.
          </p>
        </div>
      </aside>
    </>
  );
}
