import {
  Building2Icon,
  CompassIcon,
  HandshakeIcon,
  HeartPulseIcon,
  LandmarkIcon,
  RadioTowerIcon,
  ScaleIcon,
  SearchCheckIcon,
  ServerIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  UserRoundCheckIcon,
  ZapIcon,
} from "lucide-react";

/**
 * Homepage hero visual: original, code-drawn cards about how CoreTech works with a business —
 * the hiring process, the values behind it, the industries served and the partnership model.
 * No stock photography, no people, no technical jargon.
 */

const PROCESS = [
  { icon: CompassIcon, title: "Understand your business", body: "Goals, team and culture" },
  { icon: SearchCheckIcon, title: "Search & evaluate", body: "Targeted outreach, careful screening" },
  { icon: UserRoundCheckIcon, title: "Present the right people", body: "A focused, qualified slate" },
  { icon: HandshakeIcon, title: "Offer & onboarding", body: "Support through the first day" },
] as const;

const VALUES = ["Integrity", "Confidentiality", "Accountability"] as const;

const INDUSTRIES = [
  { icon: RadioTowerIcon, label: "Telecom" },
  { icon: ServerIcon, label: "IT services" },
  { icon: Building2Icon, label: "Data centers" },
  { icon: ZapIcon, label: "Energy" },
  { icon: HeartPulseIcon, label: "Healthcare" },
  { icon: LandmarkIcon, label: "Finance" },
] as const;

function GlassChip({ icon: Icon, children, className }: { icon: typeof ShieldCheckIcon; children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`z-20 flex w-fit items-center gap-2.5 rounded-2xl border border-white/15 bg-night/75 px-3.5 py-2.5 text-sm font-medium text-white shadow-[0_10px_40px_rgb(0_0_0/0.45)] backdrop-blur-md ${className ?? ""}`}
    >
      <span className="inline-flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-teal text-night">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      {children}
    </div>
  );
}

const card = "overflow-hidden rounded-[1.75rem] border border-white/10 bg-night-800/85 text-white backdrop-blur-md";

export function HeroVisual() {
  return (
    <div
      className="relative mx-auto w-full max-w-xl [transform-style:preserve-3d] sm:h-[30rem] lg:h-[34rem]"
      role="img"
      aria-label="Illustration: CoreTech's four-step hiring process, our values of integrity, confidentiality and accountability, the industries we serve, and our long-term partnership approach"
    >
      {/* Process — how we work with a business */}
      <div
        className={`animate-float shine relative w-full p-5 sm:absolute sm:top-0 sm:right-0 sm:w-[64%] sm:translate-z-[50px] ${card}`}
        style={{ ["--tilt" as string]: "3deg" }}
      >
        <p className="text-[0.7rem] font-semibold tracking-wider text-brand-400 uppercase">Our process</p>
        <p className="mt-0.5 font-semibold">From first call to first day</p>
        <ol className="relative mt-4 space-y-3.5">
          <span aria-hidden="true" className="absolute top-4 bottom-4 left-4 w-px bg-gradient-to-b from-brand-400/70 via-brand-400/30 to-teal/60" />
          {PROCESS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="relative flex items-center gap-3">
              <span className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-night ring-1 ring-brand-400/40">
                <Icon className="size-4 text-brand-400" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  <span className="mr-1.5 text-white/40">0{i + 1}</span>
                  {title}
                </p>
                <p className="text-xs text-white/55">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Values */}
      <div
        className={`animate-float absolute top-[4%] left-0 hidden w-[33%] translate-z-[90px] p-4 shadow-xl sm:block ${card}`}
        style={{ ["--tilt" as string]: "-6deg", animationDelay: "-5s" }}
      >
        <span className="inline-flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-teal text-night">
          <ScaleIcon className="size-4.5" aria-hidden="true" />
        </span>
        <p className="mt-2.5 text-sm font-semibold">Built on integrity</p>
        <ul className="mt-2 space-y-1">
          {VALUES.map((v) => (
            <li key={v} className="flex items-center gap-1.5 text-xs text-white/65">
              <span className="size-1.5 rounded-full bg-teal" aria-hidden="true" />
              {v}
            </li>
          ))}
        </ul>
      </div>

      {/* Industries */}
      <div
        className={`animate-float-slow absolute bottom-0 left-0 hidden w-[56%] translate-z-[20px] p-5 shadow-[0_24px_70px_rgb(132_204_22/0.22)] sm:block ${card}`}
        style={{ ["--tilt" as string]: "-4deg", animationDelay: "-3s" }}
      >
        <p className="text-[0.7rem] font-semibold tracking-wider text-brand-400 uppercase">Industries we serve</p>
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {INDUSTRIES.map(({ icon: Icon, label }) => (
            <li key={label} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/[0.04] px-1 py-2.5 ring-1 ring-white/5">
              <Icon className="size-4.5 text-brand-400" aria-hidden="true" />
              <span className="text-[0.65rem] text-white/75">{label}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Partnership */}
      <div
        className={`animate-float-slow absolute right-0 bottom-[3%] hidden w-[36%] translate-z-[100px] p-4 shadow-xl sm:block ${card}`}
        style={{ ["--tilt" as string]: "5deg", animationDelay: "-1.5s" }}
      >
        <div className="flex items-center gap-2">
          <span className="inline-flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-teal text-night">
            <TrendingUpIcon className="size-4" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold">Long-term partner</p>
        </div>
        <p className="mt-2 text-xs text-white/60">We measure success by how well your hires grow with your business.</p>
      </div>

      <GlassChip icon={HandshakeIcon} className="absolute bottom-[-1.75rem] left-[6%] hidden translate-z-[130px] sm:flex">
        Partnership, not transactions
      </GlassChip>
      <GlassChip icon={ShieldCheckIcon} className="relative mt-4 sm:absolute sm:right-[-1rem] sm:bottom-[30%] sm:mt-0 sm:translate-z-[130px]">
        Integrity in every search
      </GlassChip>
    </div>
  );
}
