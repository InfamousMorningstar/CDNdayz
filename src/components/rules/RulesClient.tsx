"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Shield, Hammer, MessageSquare, AlertTriangle, BookOpen, Terminal, Construction, Users, Home, ExternalLink, Cpu, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DiscordLink } from '@/components/ui/DiscordLink';
import { DISCORD_SUPPORT_CHANNEL_URL } from '@/lib/links';
import { getBuildingServerNames } from '@/lib/servers';

type Tab = 'general' | 'building' | 'scifi';

const chapters = {
  general: {
    label: 'General & Discord',
    icon: Shield,
    links: [
      ['hardcore', 'Hardcore server rules'],
      ['community-standards', 'Community standards'],
      ['ticket-system', 'Ticket system'],
      ['important-notes', 'Important notes'],
      ['communication', 'Communication protocols'],
    ],
  },
  building: {
    label: 'Base Building',
    icon: Hammer,
    links: [
      ['build-zones', 'Build zones & radius'],
      ['building-systems', 'Systems'],
      ['territory-setup', 'Territory setup'],
      ['bunkers', 'Bunkers'],
      ['housing', 'Housing'],
    ],
  },
  scifi: {
    label: 'Sci-fi Archive',
    icon: Cpu,
    links: [
      ['banov-archive', 'Sci-fi Banov archive'],
      ['weapon-tiers', 'Yrtsk weapons by tier'],
      ['black-market', 'Black market'],
      ['dungeon-rules', 'Dungeon rules'],
    ],
  },
} as const;

const chapterOrder: Tab[] = ['general', 'building', 'scifi'];

// Which chapter a #hash belongs to: a chapter key itself or one of its section ids.
function chapterForHash(hash: string): Tab | null {
  const id = hash.slice(1);
  if (!id) return null;
  if ((chapterOrder as string[]).includes(id)) return id as Tab;
  return chapterOrder.find((tab) => chapters[tab].links.some(([linkId]) => linkId === id)) ?? null;
}

const faqData = {
  gameplay: [
    {
      question: 'What type of server is this?',
      answer:
        `CDN is a PvE-focused network. Survival, exploration, and cooperation come first on our PvE servers. NasdaraPvp is the dedicated PvP server. Check the Hardcore Server Rules for territory PvP and raiding policies.`,
    },
    {
      question: 'How do I join the server?',
      answer:
        `Choose a server on the Servers page and copy its address. Enter the IP and game port under Direct Connect in the DayZ launcher.`,
    },
    {
      question: 'Will there be events?',
      answer:
        `Yes. PvE events, challenges, and the occasional chaos-without turning the server into a warzone.`,
    },
    {
      question: 'Is base building allowed?',
      answer:
        `Of course. Build your empire. Just don't expect it to survive bad decisions.`,
    },
    {
      question: 'How do I takedown BLR deployable house?',
      answer:
        `Claim your house, make sure it's completely empty, and equip a hammer or pliers.
Stand outside facing the door, look at it, and you'll get the "Fold" option.

Note: If it's not working, something's off - either it's not claimed, not empty, or you're not at the door.`,
    },
    {
      question: 'Will my progress be wiped?',
      answer:
        `Wipes happen when necessary (updates, major changes, etc.). We don't do it for fun-but sometimes DayZ demands sacrifice.`,
    },
    {
      question: 'Can I suggest features or changes?',
      answer:
        `Absolutely. Good ideas get considered. Bad ideas... also get considered, briefly, before being ignored with respect.`,
    },
  ],
  rules: [
    {
      question: 'Is PvP allowed at all?',
      answer: `NasdaraPvp is the dedicated PvP server. On Hardcore servers, check the Hardcore Server Rules for territory PvP and raiding policies.`,
    },
    {
      question: 'What happens if I break the rules?',
      answer:
        `Depends on how creative you got. Could be a warning, could be a ban. We're fair-but we're not here to babysit.`,
    },
    {
      question: 'Are there active admins?',
      answer:
        `Yes. We're around, watching, and occasionally fixing things before you even notice they broke.`,
    },
  ],
  technical: [
    {
      question: 'Do I need to install mods?',
      answer:
        `Yes. The launcher will automatically download everything you need. If it doesn't... well, technology has chosen violence that day-restart and try again.`,
    },
    {
      question: 'Who do I contact if something breaks?',
      answer:
        `Hit us up on Discord. If it's broken, we want to know. If it's really broken, we probably already know.`,
    },
    {
      question: 'Why am I getting kicked with "Server has a more recent version" or PBO errors?',
      answer:
        `That's DayZ politely telling you: "your mods are outdated, fix your life."

What's happening:
The server updated a mod (like Expansion), but your local version didn't. Even being slightly behind = instant kick.

How to fix it (properly, not guessing):
Step 1 - ALWAYS join through the DayZ Launcher
Not the in-game browser. The launcher actually syncs mods correctly.

Step 2 - Let the launcher update everything
Click the server
Hit Join
Click "Setup DLCs and Mods" if prompted
Wait. Don't rush it. Let it finish.

Step 3 - If you're still getting kicked (common with Expansion mods):
Go to the Mods tab
Find the problem mod (e.g. DayZ Expansion Bundle)
Unsubscribe -> Resubscribe
Let it fully reinstall

Step 4 - Restart the launcher + Steam
Yes, it matters. DayZ sometimes just refuses to cooperate until you do.

Step 5 - Last resort (but works):
Right-click DayZ in Steam -> Properties -> Installed Files -> Verify integrity
Relaunch and join again

Pro Tip:
If you see words like "PBO", "more recent version", or "data verification error" - it's almost always a mod mismatch, not your internet, not the server "being broken".

Still not working?
Then it's actually our problem. Open a ticket in Discord, and we'll take a look.`,
    },
  ],
} as const;

export function RulesClient() {
  const [activeTab, setActiveTab] = useState<Tab>('general');
  const [faqQuery, setFaqQuery] = useState('');

  // Only the active chapter is rendered, so links like /rules#pvp-rules need
  // to open the right chapter first and then scroll once it has rendered.
  useEffect(() => {
    function openFromHash() {
      const tab = chapterForHash(location.hash);
      if (!tab) return;
      setActiveTab(tab);
      const id = location.hash.slice(1);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    }
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  const filterFaq = (items: readonly { question: string; answer: string }[]) => {
    const query = faqQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => {
      const text = `${item.question} ${item.answer}`.toLowerCase();
      return text.includes(query);
    });
  };

  const filteredGameplay = filterFaq(faqData.gameplay);
  const filteredRules = filterFaq(faqData.rules);
  const filteredTechnical = filterFaq(faqData.technical);
  const hasFaqResults = filteredGameplay.length > 0 || filteredRules.length > 0 || filteredTechnical.length > 0;

  return (
    <div className="handbook-layout">
      <nav className="handbook-nav" aria-label="Rules handbook">
        <div role="group" aria-label="Rule chapters" className="handbook-chapters">
          {chapterOrder.map((chapter) => {
            const { label, icon: Icon } = chapters[chapter];
            return (
              <button
                key={chapter}
                type="button"
                aria-pressed={activeTab === chapter}
                aria-controls="handbook-chapter"
                onClick={() => {
                  setActiveTab(chapter);
                  window.history.replaceState(null, '', '#' + chapter);
                }}
              >
                <Icon size={17} aria-hidden="true" /> {label}
              </button>
            );
          })}
        </div>
        <ul className="handbook-section-links" aria-label={chapters[activeTab].label + ' sections'}>
          {chapters[activeTab].links.map(([id, label]) => (
            <li key={id}><a href={'#' + id}>{label}</a></li>
          ))}
        </ul>
        <a className="handbook-nav-link" href="#faq"><BookOpen size={16} aria-hidden="true" /> FAQs</a>
        <Link className="handbook-nav-link" href="/rules/building">
          Building rules <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </nav>

      <div className="handbook-reading">
        <div id="handbook-chapter" role="region" aria-label={chapters[activeTab].label}>
          {activeTab === 'general' ? (
            <div key="general" className="handbook-policy space-y-8">
              <section id="hardcore" className="handbook-policy-section handbook-alert">
                <div className="flex items-center gap-3 mb-4">
                  <AlertTriangle className="text-red-600 dark:text-red-400 w-6 h-6" />
                  <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Hardcore Server Rules</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-red-500/25 bg-gray-50 dark:bg-black/30 p-4">
                    <p className="text-sm text-gray-900 dark:text-white font-semibold mb-2">Donation Items/Gear Policy</p>
                    <p className="text-sm text-gray-600 dark:text-neutral-300">HC servers DO NOT allow Donation Items/Gear.</p>
                    <p className="text-xs text-gray-400 dark:text-neutral-500 mt-2">
                      Reason: Donation Items/Gear is OP and breaks hardcore gameplay balance.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-red-500/25 bg-gray-50 dark:bg-black/30 p-4">
                    <p className="text-sm text-gray-900 dark:text-white font-semibold mb-2">Raiding Policy</p>
                    <p className="text-sm text-gray-600 dark:text-neutral-300">HC servers ALLOW raiding.</p>
                    <p className="text-xs text-gray-400 dark:text-neutral-500 mt-2">Players must record raids as proof.</p>
                  </div>

                  <div className="rounded-2xl border border-red-500/25 bg-gray-50 dark:bg-black/30 p-4 md:col-span-2">
                    <p className="text-sm text-gray-900 dark:text-white font-semibold mb-2">Territories</p>
                    <p className="text-sm text-gray-600 dark:text-neutral-300">Territories are PvP zones.</p>
                    <p className="text-xs text-gray-400 dark:text-neutral-500 mt-2">No PvE protection in these areas.</p>
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8">
                {/* General Conduct */}
                <section id="community-standards" className="handbook-policy-section">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <Users className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Community Standards</h2>
                  </div>
                  <ul className="space-y-4 text-gray-600 dark:text-neutral-300 text-sm">
                    <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>Above all, let{`'`}s keep our space friendly, respectful, and fun for everyone. We have mostly PVE servers, and being kind can go a long way.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>We{`'`}re here to build a community where everyone feels welcome. Please use the ticket system and forums to get help or share your thoughts.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>Do not DM the admins about game issues unless specifically given permission to do so for a specific case. Use the ticket system.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>Admins are here to keep things running smoothly, and the ticket system helps us help you.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>Keep nicknames relatively appropriate (no blank, offensive, sexually explicit, unreadable/untaggable Unicode)</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>Keep profile pictures relatively appropriate (no offensive, graphic, sexually explicit)</span>
                    </li>
                     <li className="flex gap-3">
                      <span className="text-red-500">•</span>
                      <span>Always ask before sending direct messages to other members.</span>
                    </li>
                  </ul>
                </section>

                {/* Ticket System */}
                <section id="ticket-system" className="handbook-policy-section">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <Terminal className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Ticket System</h2>
                  </div>
                  <p className="text-gray-500 dark:text-neutral-400 mb-4 text-sm">Use when you want to chat with an Admin or if you have an in-game issue.</p>
                  <DiscordLink href={DISCORD_SUPPORT_CHANNEL_URL} className="inline-block mb-4">
                    <Button className="bg-[#5865F2] hover:bg-[#4752C4] text-white border-none">
                      <span className="mr-2">Open a Ticket</span>
                      <ExternalLink className="w-4 h-4" />
                    </Button>
                  </DiscordLink>
                  <div className="bg-gray-100 dark:bg-black/40 p-4 rounded border border-gray-200 dark:border-white/5 mb-4 font-mono text-xs text-gray-600 dark:text-neutral-300">
                    <p className="text-neutral-500 mb-2 border-b border-gray-200 dark:border-white/5 pb-1 uppercase tracking-widest font-bold text-[10px]">Required Layout</p>
                    <p>Game: Server Name/Map</p>
                    <p>Issue: Description</p>
                    <p>Location on the map (if needed):</p>
                    <p>In-game name:</p>
                  </div>
                  <div className="space-y-3 text-sm text-gray-500 dark:text-neutral-400">
                     <p className="flex gap-2">
                       <span className="text-red-500 font-bold">⚠</span>
                       <span>Use the above layout; any other entry will be deleted until the ticket has this info.</span>
                     </p>
                     <p>
                       Admins do want to help you. Though writing &quot;heli went missing&quot; or &quot;drop/give Donation Items/Gear&quot; doesn{`'`}t help anyone.
                     </p>
                     <p className="italic text-neutral-500">
                       Politeness will also make things go smoother. Our admins are on throughout the day, but not all day, so please be patient when making a ticket.
                     </p>
                  </div>
                </section>

                <section id="important-notes" className="handbook-policy-section md:col-span-2">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <AlertTriangle className="text-amber-700 dark:text-amber-400 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Important Notes</h2>
                  </div>
                  <ul className="space-y-4 text-sm text-gray-600 dark:text-neutral-300">
                    <li className="flex gap-3">
                      <span className="text-amber-700 dark:text-amber-400">•</span>
                      <span>Items, helis, and vehicles are not replaceable. Admins will not log in to fix or un-flip vehicles; use a vehicle recovery cone instead (available at trader).</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-amber-700 dark:text-amber-400">•</span>
                      <span>DayZ vehicles are unstable at the best of times. Be aware of what you are risking before something, or someone, goes sideways at 150 km/h.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-amber-700 dark:text-amber-400">•</span>
                      <span>Items lost during restarts are not replaced. All servers give timed warnings so you can get yourself safe before the restart hits.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-amber-700 dark:text-amber-400">•</span>
                      <span>Our admins are on throughout the day, but not all day, so please be patient when making a ticket.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-amber-700 dark:text-amber-400">•</span>
                      <span>Do not DM admins unless they tell you otherwise, and do not join admin voice chats to ask for something that should be handled in a ticket.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="text-amber-700 dark:text-amber-400">•</span>
                      <span>The ticket system is for us as much as it is for you. It helps us track bugs and issues, and skipping that process breaks that workflow. Tickets can be made in Discord in the open-a-ticket channel.</span>
                    </li>
                  </ul>
                </section>

                {/* Chat Rules */}
                <section id="communication" className="handbook-policy-section md:col-span-2">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <MessageSquare className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Communication Protocols</h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-6">
                    {/* Text Chat */}
                    <div>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                        <Terminal size={16} /> Text Chat
                      </h3>
                      <ul className="space-y-2 text-gray-600 dark:text-neutral-300 text-sm">
                        <li className="flex gap-2"><span className="text-red-500">›</span> Respect everyone you interact with here.</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> No NSFW/NSFL content (Sexually explicit, gore).</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> Keep chat spam to a minimum so everyone can enjoy the conversation.</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> Do not publish personal information (including real names, addresses, emails, passwords, bank information, etc.)</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> Keep disagreements focused on the topic, not on each other.</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> No offensive content (racism, sexism, hate speech, etc.)</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> Do not advertise without permission.</li>
                        <li className="flex gap-2"><span className="text-red-500">›</span> Help us keep channels organized by chatting about the right topics in the right places.</li>
                      </ul>
                    </div>
                    
                    <div className="space-y-8">
                      {/* Voice Chat */}
                      <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                          <Users size={16} /> Voice Chat
                        </h3>
                        <ul className="space-y-2 text-gray-600 dark:text-neutral-300 text-sm">
                          <li className="flex gap-2"><span className="text-red-500">›</span> Please use the voice channels that best fit your conversation.</li>
                          <li className="flex gap-2"><span className="text-red-500">›</span> Avoid mic spam and keep your audio clear and pleasant for everyone.</li>
                        </ul>
                      </div>

                      {/* In-Game */}
                      <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                          <Shield size={16} /> In-Game
                        </h3>
                        <ul className="space-y-2 text-gray-600 dark:text-neutral-300 text-sm">
                          <li className="flex gap-2">
                            <span className="text-red-500">›</span> 
                            <span>Please claim any AI missions or Drops you are about to take on. Claim radius - within shooting distance (500m is a good reference point).</span>
                          </li>
                          <li className="flex gap-2">
                            <span className="text-red-500">›</span> 
                            <span>Reiterating: Respect everyone you interact with here. <strong className="text-gray-900 dark:text-white">Toxicity is not welcome on the CDN servers.</strong></span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                  
                  {/* Admin Rights */}
                  <div className="pt-6 border-t border-gray-200 dark:border-white/5">
                    <h3 className="text-lg font-bold text-red-500 mb-3 flex items-center gap-2">
                        <AlertTriangle size={16} /> Admin Rights
                    </h3>
                    <p className="text-gray-500 dark:text-neutral-400 text-sm mb-3 font-medium">Admins reserve the right to:</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-gray-600 dark:text-neutral-300">
                      <div className="bg-gray-50 dark:bg-neutral-950/30 p-3 rounded border border-gray-200 dark:border-white/5">
                        <span className="text-red-700 dark:text-red-500 font-bold mr-2">1.</span>
                        Remove messages they deem inappropriate.
                      </div>
                      <div className="bg-gray-50 dark:bg-neutral-950/30 p-3 rounded border border-gray-200 dark:border-white/5">
                         <span className="text-red-700 dark:text-red-500 font-bold mr-2">2.</span>
                         Remove users they deem disruptive to the CDN server.
                      </div>
                      <div className="bg-gray-50 dark:bg-neutral-950/30 p-3 rounded border border-gray-200 dark:border-white/5">
                         <span className="text-red-700 dark:text-red-500 font-bold mr-2">3.</span>
                         Ignore anyone arguing with them about their choices.
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : activeTab === 'building' ? (
            <div key="building" className="handbook-policy space-y-8">
              {/* Build Radius & Restrictions */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-8">
                <section id="build-zones" className="handbook-policy-section lg:col-span-2">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <Construction className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Build Zones & Radius</h2>
                  </div>
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-red-950/10 border border-red-500/20 p-4 rounded">
                        <h3 className="font-bold text-red-600 dark:text-red-400 mb-2">Military Areas</h3>
                        <ul className="text-sm text-gray-600 dark:text-neutral-300 space-y-2">
                          <li><strong className="text-gray-900 dark:text-white">1000m</strong> - Large Areas (2+ buildings/tents)</li>
                          <li><strong className="text-gray-900 dark:text-white">500m</strong> - Smaller Areas (2 or fewer tents)</li>
                        </ul>
                      </div>
                      <div className="bg-amber-950/10 border border-amber-500/20 p-4 rounded">
                        <h3 className="font-bold text-amber-700 dark:text-amber-400 mb-2">Traders & Missions</h3>
                        <ul className="text-sm text-gray-600 dark:text-neutral-300 space-y-2">
                          <li><strong className="text-gray-900 dark:text-white">1000m</strong> - All Traders (General)</li>
                          <li><strong className="text-gray-900 dark:text-white">500m</strong> - Namalsk Traders Only</li>
                          <li>
                            <strong className="text-gray-900 dark:text-white">500m</strong> - AI Missions
                            <span className="block text-[10px] text-gray-500 dark:text-neutral-500 font-normal mt-0.5 leading-tight">
                              (Strictly enforced to prevent mission blocking)
                            </span>
                          </li>
                        </ul>
                      </div>
                    </div>
                    <div className="bg-gray-100 dark:bg-neutral-800/30 p-4 rounded border-l-2 border-red-500 space-y-2">
                      <p className="text-sm text-gray-600 dark:text-neutral-400">
                        <strong className="text-gray-900 dark:text-white">Note:</strong> Some maps can make this difficult, so if your territory is within 25-30 metres of the 1,000-metre boundary, you should be good. Do your best to stick to the 1000-metre radius, though.
                      </p>
                      <p className="text-sm text-gray-600 dark:text-neutral-400">
                        <strong className="text-gray-900 dark:text-white">Grace Period:</strong> Those who do not adhere to these rules may find their base deleted.
                        <br/>
                        <span className="text-gray-500 dark:text-neutral-500 text-xs mt-1 block">
                          – If you are online: Admins will try to talk to you in person first.
                          <br/>
                          – If you are offline: An admin will place a sign by your base. Please follow instructions on the sign.
                        </span>
                      </p>
                    </div>
                  </div>
                </section>

                <section id="building-systems" className="handbook-policy-section">
                   <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <Hammer className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Systems</h2>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <Badge variant="outline" className="mb-2 text-red-600 dark:text-red-400 border-red-500/30">Expansion Building</Badge>
                      <p className="text-xs text-gray-500 dark:text-neutral-500">{getBuildingServerNames('expansion').join(', ')}</p>
                    </div>
                    <div>
                      <Badge variant="outline" className="mb-2 text-amber-700 dark:text-amber-400 border-amber-500/30">Base Building Plus</Badge>
                      <p className="text-xs text-gray-500 dark:text-neutral-500">{getBuildingServerNames('bbp').join(', ')}</p>
                    </div>
                    <div>
                      <Badge variant="outline" className="mb-2 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">No Mod</Badge>
                      <p className="text-xs text-gray-500 dark:text-neutral-500">{getBuildingServerNames('vanilla').join(', ')}</p>
                    </div>
                    <div className="pt-2">
                         <a href="/features" className="text-xs text-red-700 hover:text-red-900 dark:text-red-500 dark:hover:text-red-400 underline decoration-red-500/30 underline-offset-4">
                            View Detailed System Features &rarr;
                         </a>
                    </div>
                  </div>
                </section>
              </div>

              <section id="territory-setup" className="handbook-policy-section md:col-span-2">
                <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                  <BookOpen className="text-blue-700 dark:text-blue-400 w-6 h-6" />
                  <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Territory Setup</h2>
                </div>
                <div className="rounded border border-blue-500/20 bg-blue-500/10 p-4 text-sm text-blue-900 dark:text-blue-100/90 flex gap-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-blue-500 dark:text-blue-300" />
                  <p>
                    To create a territory, place a <strong className="text-blue-950 dark:text-white">Flag Kit</strong>. On some maps it is sold at the Trader, and on others you can craft one with <strong className="text-blue-950 dark:text-white">3 short sticks and rope</strong>. If you place your territory and want to move it, press <strong className="text-blue-950 dark:text-white">B</strong>, open <strong className="text-blue-950 dark:text-white">Manage Territory</strong>, and delete it. You will get the Flag Kit back so you can place it somewhere else. The <strong className="text-blue-950 dark:text-white">B</strong> menu also has other usefull in-game info and tips.
                  </p>
                </div>
              </section>

              {/* Bunkers & Specialty */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8">
                <section id="bunkers" className="handbook-policy-section">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <Shield className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Bunkers</h2>
                  </div>
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg font-bold mb-2 text-red-600 dark:text-red-400">Type 1: Purchasable</h3>
                      <ol className="list-decimal list-inside text-sm text-gray-700 dark:text-neutral-300 space-y-1 ml-2">
                        <li>Buy Kit & 2 Territory Flags from Building Trader.</li>
                        <li>Place Main Flag & create territory.</li>
                        <li>Place Bunker – <span className="text-red-600 dark:text-red-400">Must be on solid ground or a ground floor.</span> If you try anything else, you risk falling under the structure or into rocks when exiting.</li>
                        <li>Open lid to attach CodeLock.</li>
                        <li>Enter & place 2nd Flag (Use similar name with a 1 or 2 added at the end).</li>
                      </ol>
                    </div>
                    <div>
                      <h3 className="text-lg font-bold mb-2 text-red-600 dark:text-red-400">Type 2: Crafted</h3>
                      <div className="text-sm text-gray-500 dark:text-neutral-400 mb-2">
                        <strong className="text-gray-900 dark:text-white block mb-1">Equipment Needed:</strong>
                        <ul className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
                           <li>• Bunker Shovel (Trader)</li>
                           <li>• Pickaxe (Digging)</li>
                           <li>• Hammer (Supports/Lights)</li>
                           <li>• Axe/Hatchet (Logs)</li>
                           <li>• Saw (Planks)</li>
                           <li>• Nails</li>
                           <li>• H7 Headlights/Cable Reels</li>
                           <li>• Logs (Supports/Planks)</li>
                           <li>• Stone (Floor/Roof/Walls)</li>
                           <li>• Territory Flag</li>
                        </ul>
                      </div>
                      <ol className="list-decimal list-inside text-sm text-gray-700 dark:text-neutral-300 space-y-1 ml-2">
                        <li>Find spot & dig entrance with Bunker Shovel.</li>
                        <li>Lock entrance.</li>
                        <li>Inside: Place Territory Flag (50m radius).</li>
                        <li>Use Tab Key to see resource requirements for walls/lights.</li>
                      </ol>
                    </div>
                  </div>
                </section>

                <section id="housing" className="handbook-policy-section">
                  <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-white/5">
                    <Home className="text-red-500 w-6 h-6" />
                    <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white">Housing</h2>
                  </div>
                  <div className="space-y-6">
                    <div className="rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-900/15 p-4 sm:p-5">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
                        <div>
                          <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">BLR Housing Vehicle Placement Notice</h3>
                          <p className="text-sm text-gray-700 dark:text-neutral-300 mt-2 leading-relaxed">
                            Some BLR houses have a known garage issue. If a vehicle is parked too close to the house, driveway, or porch,
                            the virtual garage may fail to bring it out and return an object-blocking error.
                          </p>
                          <p className="text-sm text-gray-700 dark:text-neutral-300 mt-2 leading-relaxed">
                            Please do not land or park directly in these tight areas. Leave clear space between your house and vehicle so it can be spawned from the virtual garage correctly.
                          </p>
                          <p className="text-sm text-gray-700 dark:text-neutral-300 mt-2 leading-relaxed">
                            When you are ready to store a vehicle in the virtual garage, make sure there is clear space between the vehicle and the house so no blockage occurs when trying to respawn it.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Rag Cabins</h3>
                      <p className="text-sm text-gray-500 dark:text-neutral-400 mb-2">Available ONLY on <span className="text-gray-900 dark:text-white">Noob Chernarus</span>.</p>
                      <p className="text-sm text-gray-600 dark:text-neutral-300">
                        Purchasable at Building Trader. Place carefully as they do not break down well. Adhere to all build radii.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Portable Housing</h3>
                      <p className="text-sm text-gray-600 dark:text-neutral-300 mb-2">
                         9 options purchasable at Build Trader (Shacks to Mansions). Each includes a working fireplace/stove.
                      </p>
                      <ol className="list-decimal list-inside text-sm text-gray-600 dark:text-neutral-300 space-y-1 ml-2">
                        <li>Buy & Place in a valid location.</li>
                        <li>Look at door & select <strong className="text-gray-900 dark:text-white">&quot;Claim House&quot;</strong> from scroll options.</li>
                        <li>Use &quot;Invite Members&quot; from scroll options to give access.</li>
                      </ol>
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">General Building</h3>
                      <ul className="text-sm text-gray-600 dark:text-neutral-300 space-y-3">
                        <li className="flex gap-2">
                          <span className="text-red-500">•</span>
                          <span><strong>Clutter:</strong> Only place items like tents, etc., that you are actively using. Keep hoarding of gear/weapons to a minimum to avoid server lag.</span>
                        </li>
                        <li className="flex gap-2">
                          <span className="text-red-500">•</span>
                          <span><strong>Obstruction:</strong> Do not block other survivors, bases, or public access points/monuments. Griefing is frowned upon.</span>
                        </li>
                        <li className="flex gap-2">
                          <span className="text-red-500">•</span>
                          <span><strong>Rendering:</strong> Please do not build within the rendering distance of another base.</span>
                        </li>
                        <li className="flex gap-2">
                          <span className="text-red-500">•</span>
                          <span><strong>Dono Bases:</strong> Do not move into unoccupied &quot;premade&quot; bases. These are set aside by staff. Open a ticket in #support if you are unsure about one.</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <div key="scifi" className="handbook-policy space-y-5">
              {/* Banner + Rep side by side */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <section id="banov-archive" className="handbook-policy-section handbook-archive lg:col-span-2">
                  <div className="flex items-center gap-2 mb-2">
                    <Cpu className="text-violet-700 dark:text-violet-400 w-5 h-5 shrink-0" />
                    <h2 className="text-xl font-heading font-bold text-gray-900 dark:text-white">Sci-fi Banov archive</h2>
                    <Badge variant="outline" className="ml-auto border-violet-500/40 text-violet-700 dark:text-violet-400 bg-violet-500/10 text-xs">Banov Map</Badge>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-neutral-400 leading-relaxed">
                    Uses custom <strong className="text-gray-900 dark:text-white">Yrtsk</strong> weapons split across 5 tiers.
                    {' '}<span className="text-emerald-800 dark:text-emerald-300 font-semibold">Tiers 1–3</span> at the Trader,
                    {' '}<span className="text-violet-700 dark:text-violet-400 font-semibold">Tiers 4–5</span> Blackmarket only.
                    {' '}Tier 1 is the weakest — Tier <span className="text-amber-700 dark:text-amber-400 font-semibold">5</span> is the strongest.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-black/20 border border-violet-500/20 text-violet-700 dark:text-violet-300">Permadeath Dungeon</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-black/20 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300">Rep Progression</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-black/20 border border-amber-500/20 text-amber-700 dark:text-amber-300">Parkour Blackmarket</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 dark:bg-black/20 border border-rose-500/20 text-rose-700 dark:text-rose-300">Hidden Special Trader</span>
                  </div>
                </section>

                <section id="reputation" className="handbook-policy-section">
                  <p className="text-xs text-gray-500 dark:text-neutral-500 uppercase tracking-widest font-mono mb-3">Rep Required to Unlock</p>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center justify-between">
                      <span className="text-gray-700 dark:text-neutral-300">Vehicle Trader</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">10,000</span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span className="text-gray-700 dark:text-neutral-300">Aircraft Trader</span>
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-400">20,000</span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span className="text-gray-700 dark:text-neutral-300">Special Trader</span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">25,500</span>
                    </li>
                    <li className="flex items-center justify-between border-t border-gray-200 dark:border-white/5 pt-2">
                      <span className="text-gray-700 dark:text-neutral-300">Black Market</span>
                      <span className="font-mono font-bold text-violet-700 dark:text-violet-400">50,000</span>
                    </li>
                    <li className="flex items-center justify-between border-t border-gray-200 dark:border-white/5 pt-2">
                      <span className="text-gray-500 dark:text-neutral-500 text-xs">Zombie kill</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 text-xs">+10 rep</span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span className="text-gray-500 dark:text-neutral-500 text-xs">Rainbow Bear kill</span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400 text-xs">+100 rep</span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span className="text-gray-500 dark:text-neutral-500 text-xs">AI Mercenaries kill</span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400 text-xs">+100 rep</span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span className="text-gray-500 dark:text-neutral-500 text-xs">Fleshpound kill</span>
                      <span className="font-mono font-bold text-rose-700 dark:text-rose-400 text-xs">+500 rep</span>
                    </li>
                  </ul>
                </section>
              </div>

              {/* All Weapon Tiers — compact pill layout */}
              <section id="weapon-tiers" className="handbook-policy-section">
                <div className="flex items-center gap-3 mb-4">
                  <p className="text-xs text-gray-500 dark:text-neutral-500 uppercase tracking-widest font-mono">Yrtsk Weapons by Tier</p>
                  <div className="flex gap-2 ml-auto">
                    <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 text-xs">Trader T1–3</Badge>
                    <Badge variant="outline" className="border-violet-500/40 text-violet-700 dark:text-violet-400 bg-violet-500/10 text-xs">Blackmarket T4–5</Badge>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                  {/* Tier 1 */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="w-5 h-5 rounded bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 flex items-center justify-center text-[10px] font-bold text-neutral-500">1</span>
                      <span className="text-xs font-bold text-gray-500 dark:text-neutral-400">Tier 1</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['Armadilo','Boar','Claw','Grizzly','Hedgehog','Puma','Wolverine'].map(w => (
                        <span key={w} className="text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700">{w}</span>
                      ))}
                    </div>
                  </div>
                  {/* Tier 2 */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="w-5 h-5 rounded bg-emerald-100 dark:bg-emerald-900/20 border border-emerald-300 dark:border-emerald-500/40 flex items-center justify-center text-[10px] font-bold text-emerald-600 dark:text-emerald-400">2</span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Tier 2</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['Lizard','Panther','Red Fox','Rhino','Shark','Sparrow'].map(w => (
                        <span key={w} className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/20">{w}</span>
                      ))}
                    </div>
                  </div>
                  {/* Tier 3 */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="w-5 h-5 rounded bg-blue-100 dark:bg-blue-900/20 border border-blue-300 dark:border-blue-500/40 flex items-center justify-center text-[10px] font-bold text-blue-600 dark:text-blue-400">3</span>
                      <span className="text-xs font-bold text-blue-600 dark:text-blue-400">Tier 3</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['Bee','Bull','Crocodile','Grey Wolf','Porcupine','Tiger'].map(w => (
                        <span key={w} className="text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20">{w}</span>
                      ))}
                    </div>
                  </div>
                  {/* Tier 4 */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="w-5 h-5 rounded bg-violet-100 dark:bg-violet-900/20 border border-violet-300 dark:border-violet-500/40 flex items-center justify-center text-[10px] font-bold text-violet-600 dark:text-violet-400">4</span>
                      <span className="text-xs font-bold text-violet-600 dark:text-violet-400">Tier 4</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['A White Whisper','All of Existence','Bars','Corw','Eagle','Fang','Glimpses','Glossy Chip','Ignorance','Sin','Slasher','Sunrise'].map(w => (
                        <span key={w} className="text-[11px] px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-900/10 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/20">{w}</span>
                      ))}
                    </div>
                  </div>
                  {/* Tier 5 */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="w-5 h-5 rounded bg-amber-100 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-500/40 flex items-center justify-center text-[10px] font-bold text-amber-600 dark:text-amber-400">5</span>
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400">Tier 5</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['Ant','Bulldog','Hawkmoon','Piranha','Snake','The Sign','Thousand Burning Suns'].map(w => (
                        <span key={w} className="text-[11px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-900/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/20">{w}</span>
                      ))}
                    </div>
                  </div>
                  {/* Other */}
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="w-5 h-5 rounded bg-rose-100 dark:bg-rose-900/20 border border-rose-300 dark:border-rose-500/40 flex items-center justify-center text-[10px] font-bold text-rose-500 dark:text-rose-400">~</span>
                      <span className="text-xs font-bold text-rose-700 dark:text-rose-400">Other</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['Etude','Reaper ScarH','RSASS Hogasswhoop','Sci-fi Glock','Sonata','Suite'].map(w => (
                        <span key={w} className="text-[11px] px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-900/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/20">{w}</span>
                      ))}
                    </div>
                    <p className="text-[10px] text-neutral-500 mt-2">Tier 4/5 range</p>
                  </div>
                </div>
              </section>

              {/* Black Market Spoiler Policy */}
              <section id="black-market" className="handbook-policy-section">
                <div className="flex items-center gap-2 mb-3 pb-3 border-b border-violet-500/20">
                  <Shield className="text-violet-700 dark:text-violet-400 w-4 h-4 shrink-0" />
                  <h3 className="font-heading font-bold text-gray-900 dark:text-white">Black Market — Discovery Policy</h3>
                  <span className="ml-auto text-[10px] text-violet-700 dark:text-violet-300 border border-violet-500/30 rounded-full px-2 py-0.5 font-mono uppercase tracking-wider">Sci-Fi Banov Only</span>
                </div>
                <ul className="space-y-2.5 text-sm text-gray-600 dark:text-neutral-300">
                  <li className="flex gap-2"><span className="text-red-500 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">Do not spoil the location.</strong> Posting or broadcasting the Black Market&apos;s whereabouts in chat is not allowed — half the fun is finding it yourself. Any Discord messages revealing the location will be <strong className="text-red-600 dark:text-red-400">deleted</strong>.</span></li>
                  <li className="flex gap-2"><span className="text-amber-700 dark:text-amber-400 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">Hints are fine, coords are not.</strong> Vague clues in chat are acceptable; dropping a pin or naming the exact spot is not.</span></li>
                  <li className="flex gap-2"><span className="text-emerald-700 dark:text-emerald-400 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">Bringing friends is fair game.</strong> If you team up with players who haven&apos;t found it yet and you all just <em>happen</em> to be heading that way together… that&apos;s just good teamwork. 😉</span></li>
                </ul>
              </section>

              {/* Dungeon + Blackmarket + Special Trader */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <section id="dungeon-rules" className="handbook-policy-section handbook-alert md:col-span-2">
                  <div className="flex items-center gap-2 mb-4 pb-3 border-b border-red-500/20">
                    <AlertTriangle className="text-red-600 dark:text-red-400 w-4 h-4 shrink-0" />
                    <h3 className="font-heading font-bold text-gray-900 dark:text-white">Dungeon Rules</h3>
                  </div>
                  <ul className="space-y-2.5 text-sm text-gray-600 dark:text-neutral-300">
                    <li className="flex gap-3 rounded-md border border-red-500/30 bg-red-50 dark:bg-red-950/20 px-3 py-2"><span className="text-red-600 dark:text-red-400 shrink-0 font-bold">!</span><span><strong className="text-red-700 dark:text-red-300 uppercase tracking-wide">Death inside is final</strong> — there is <strong className="text-gray-900 dark:text-white">no TP back</strong> and <strong className="text-gray-900 dark:text-white">no admin assistance</strong>. That is part of the game, so make sure you bring something, <em>wink wink</em>, that can help save your loot.</span></li>
                    <li className="flex gap-2"><span className="text-red-500 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">One Way In, One Way Out</strong> — entry is through the black door only. Exit is through the red door located somewhere inside the dungeon. It exists, but it is intentionally not obvious.</span></li>
                    <li className="flex gap-2"><span className="text-red-500 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">Punch Card Required</strong> — you must have a punch card to enter the dungeon.</span></li>
                    <li className="flex gap-2"><span className="text-red-500 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">One Group At A Time</strong> — only one group may be inside the dungeon at any time. Wait until they are fully out before your group enters.</span></li>
                    <li className="flex gap-2"><span className="text-amber-700 dark:text-amber-400 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">Start:</strong> Announce <span className="font-mono text-xs bg-gray-100 dark:bg-black/20 px-1 py-0.5 rounded">Starting dungeon run</span> in chat before entering.</span></li>
                    <li className="flex gap-2"><span className="text-amber-700 dark:text-amber-400 shrink-0">›</span><span><strong className="text-gray-900 dark:text-white">Finish:</strong> Announce <span className="font-mono text-xs bg-gray-100 dark:bg-black/20 px-1 py-0.5 rounded">Dungeon completed [name]</span> in chat on completion.</span></li>
                  </ul>
                </section>

                <div className="flex flex-col gap-5">
                  <section id="hidden-blackmarket" className="handbook-policy-section flex-1">
                    <div className="flex items-center gap-2 mb-2 pb-2 border-b border-gray-200 dark:border-white/5">
                      <Shield className="text-violet-700 dark:text-violet-400 w-3.5 h-3.5" />
                      <h3 className="font-heading font-bold text-gray-900 dark:text-white text-sm">Hidden Blackmarket</h3>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-neutral-400 leading-relaxed">
                      Survive the deadly <strong className="text-gray-900 dark:text-white">PARKOUR</strong> gauntlet to access illicit weapons and rare armor. The backdoor is deadlier than the front.
                    </p>
                  </section>

                  <section id="special-trader" className="handbook-policy-section flex-1">
                    <div className="flex items-center gap-2 mb-2 pb-2 border-b border-gray-200 dark:border-white/5">
                      <Shield className="text-amber-700 dark:text-amber-400 w-3.5 h-3.5" />
                      <h3 className="font-heading font-bold text-gray-900 dark:text-white text-sm">Special Trader</h3>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-neutral-400 leading-relaxed">
                      Elusive merchant with exclusive items. Find him in the wilds. Hint: <em className="text-gray-900 dark:text-white">&quot;It&apos;s not hard to find.&quot;</em>
                    </p>
                  </section>
                </div>
              </div>

            </div>
          )}
        </div>

        <section id="faq" className="handbook-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">FAQs</h2>
          <p>Quick answers for gameplay, rule enforcement, and common technical joining/mod issues.</p>
          <p>Note: Network default is PvE. Any Hardcore exceptions (territory PvP and raid policy) are explicitly listed in the Hardcore Server Rules section above.</p>

          <div className="handbook-search" role="search" aria-label="Search frequently asked questions">
            <Search size={19} aria-hidden="true" />
            <input
              type="search"
              value={faqQuery}
              onChange={(event) => setFaqQuery(event.target.value)}
              placeholder="Search FAQ (joining, mods, rules, performance…)"
              aria-label="Search FAQ"
            />
          </div>

          {([
            ['Gameplay', filteredGameplay],
            ['Server Rules / Gameplay', filteredRules],
            ['Joining Issues / Mods / Performance', filteredTechnical],
          ] as const).map(([title, items]) => items.length > 0 && (
            <div key={title} className="handbook-faq-group">
              <h3>{title}</h3>
              <div>
                {items.map((item) => (
                  <details key={item.question}>
                    <summary><span>{item.question}</span><span aria-hidden="true">+</span></summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
          {!hasFaqResults && (
            <p className="handbook-faq-empty" role="status">
              No FAQ entries matched your search. Try broader keywords like &quot;mods&quot;, &quot;join&quot;, or &quot;wipe&quot;.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
