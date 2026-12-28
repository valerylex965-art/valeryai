import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

import type { Mood, Persona } from "@/lib/brain-schema";

export type Activity = "idle" | "listening" | "thinking" | "speaking";

const LOOK = {
  valery: {
    skinLight: "#d9a074",
    skin: "#b9774a",
    skinDeep: "#7f4526",
    hair: "#170d09",
    hairLight: "#6b3d1c",
    lip: "#a23f3c",
    lipDeep: "#6e2422",
    iris: "#7a4a22",
    cloth: "#12141d",
    clothLight: "#262a3a",
    accent: "#F59E0B",
  },
  lex: {
    skinLight: "#c48a5d",
    skin: "#9d6540",
    skinDeep: "#683c20",
    hair: "#0b0b0f",
    hairLight: "#2a2a33",
    lip: "#84503f",
    lipDeep: "#51291f",
    iris: "#4a321d",
    cloth: "#0b111a",
    clothLight: "#1c2836",
    accent: "#00F0FF",
  },
} as const;

/** How each state reads on the face: brows, eye openness, gaze, head tilt and smile. */
function expression(activity: Activity, mood: Mood) {
  const base = { browLift: 0, browTilt: 0, eyeOpen: 1, gazeX: 0, gazeY: 0, tilt: 0, smile: 0.25, blush: 0 };
  if (activity === "listening") return { ...base, browLift: -4, eyeOpen: 1.12, tilt: 3, smile: 0.35 };
  if (activity === "thinking") return { ...base, browLift: -3, browTilt: 5, gazeX: 5, gazeY: -4, tilt: -2.5, smile: 0.05 };
  if (mood === "empathy") return { ...base, browLift: -3, browTilt: -9, eyeOpen: 0.92, tilt: 4, smile: 0.7, blush: 0.5 };
  if (mood === "focus") return { ...base, browLift: 4, browTilt: 7, eyeOpen: 0.74, smile: 0 };
  if (mood === "confirm") return { ...base, browLift: -2, eyeOpen: 1, smile: 0.85, blush: 0.2 };
  return base;
}

const AURA_STRENGTH: Record<Activity, number> = { idle: 0.55, listening: 0.85, thinking: 0.7, speaking: 1 };

function useBlink() {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          setClosed(true);
          timer = window.setTimeout(() => {
            setClosed(false);
            schedule();
          }, 130);
        },
        3000 + Math.random() * 1000,
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);
  return closed;
}

function IllustratedFace({
  persona,
  activity,
  mood,
  mouth,
}: {
  persona: Persona;
  activity: Activity;
  mood: Mood;
  mouth: RefObject<number>;
}) {
  const look = LOOK[persona];
  const face = expression(activity, mood);
  const blink = useBlink();
  const opening = useRef<SVGEllipseElement>(null);
  const lowerLip = useRef<SVGGElement>(null);
  const upperLip = useRef<SVGGElement>(null);
  const jaw = useRef<SVGGElement>(null);
  const isValery = persona === "valery";
  const id = (name: string) => `${persona}-${name}`;

  // The mouth follows the voice every frame without re-rendering the portrait.
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    const tick = () => {
      shown += ((mouth.current ?? 0) - shown) * 0.38;
      const open = shown < 0.02 ? 0 : shown;
      opening.current?.setAttribute("ry", String(0.6 + open * 11));
      opening.current?.setAttribute("rx", String(19 - open * 3));
      lowerLip.current?.setAttribute("transform", `translate(0 ${open * 9})`);
      upperLip.current?.setAttribute("transform", `translate(0 ${-open * 1.8})`);
      jaw.current?.setAttribute("transform", `translate(0 ${open * 3})`);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [mouth]);

  const ease: CSSProperties = { transition: "transform 420ms cubic-bezier(.3,.7,.3,1), opacity 420ms ease" };
  const boxed: CSSProperties = { transformBox: "fill-box", transformOrigin: "center", ...ease };
  const eyeScale = blink ? 0.06 : face.eyeOpen;
  const smileLift = face.smile * 5;

  const eye = (cx: number) => (
    <g>
      <g style={{ ...boxed, transition: "transform 90ms ease-out", transform: `scaleY(${eyeScale})` }}>
        <ellipse cx={cx} cy={212} rx={20} ry={isValery ? 11.5 : 10} fill="#f6efe8" />
        <g style={{ ...ease, transform: `translate(${face.gazeX}px, ${face.gazeY}px)` }}>
          <circle cx={cx} cy={212} r={9.5} fill={`url(#${id("iris")})`} />
          <circle cx={cx} cy={212} r={4.2} fill="#070508" />
          <circle cx={cx + 3.2} cy={208.6} r={2.3} fill="#fff" opacity={0.9} />
          <circle cx={cx - 3} cy={215} r={1.1} fill={look.accent} opacity={0.75} />
        </g>
        <ellipse cx={cx} cy={203} rx={22} ry={6} fill={look.skinDeep} opacity={0.28} />
      </g>
      <path
        d={`M${cx - 22} ${213} Q${cx} ${196 - (face.eyeOpen - 1) * 14} ${cx + 22} ${isValery ? 208 : 212}`}
        fill="none"
        stroke={look.hair}
        strokeWidth={isValery ? 3.6 : 2.6}
        strokeLinecap="round"
        style={{ ...boxed, transition: "transform 90ms ease-out", transform: blink ? "translateY(9px) scaleY(0.2)" : "none" }}
      />
    </g>
  );

  const brow = (side: -1 | 1) => {
    const cx = 200 + side * 38;
    return (
      <path
        d={`M${cx - side * 25} ${190} Q${cx - side * 4} ${isValery ? 175 : 178} ${cx + side * 24} ${isValery ? 184 : 187}`}
        fill="none"
        stroke={look.hair}
        strokeWidth={isValery ? 5 : 7}
        strokeLinecap="round"
        opacity={0.92}
        style={{
          ...boxed,
          transform: `translateY(${face.browLift}px) rotate(${side * face.browTilt}deg)`,
        }}
      />
    );
  };

  return (
    <svg viewBox="0 0 400 500" className="size-full" role="img" aria-label={isValery ? "Valery" : "Lex"}>
      <defs>
        <radialGradient id={id("skin")} cx="46%" cy="36%" r="70%">
          <stop offset="0" stopColor={look.skinLight} />
          <stop offset="0.62" stopColor={look.skin} />
          <stop offset="1" stopColor={look.skinDeep} />
        </radialGradient>
        <linearGradient id={id("neck")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.skinDeep} />
          <stop offset="1" stopColor={look.skin} />
        </linearGradient>
        <radialGradient id={id("iris")} cx="50%" cy="50%" r="50%">
          <stop offset="0.35" stopColor={look.iris} />
          <stop offset="0.85" stopColor={look.skinDeep} />
          <stop offset="1" stopColor="#120a06" />
        </radialGradient>
        <linearGradient id={id("hair")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={look.hairLight} />
          <stop offset="0.45" stopColor={look.hair} />
          <stop offset="1" stopColor={look.hair} />
        </linearGradient>
        <linearGradient id={id("cloth")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.clothLight} />
          <stop offset="1" stopColor={look.cloth} />
        </linearGradient>
        <linearGradient id={id("rim")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={look.accent} stopOpacity="0.9" />
          <stop offset="0.5" stopColor={look.accent} stopOpacity="0" />
          <stop offset="1" stopColor={look.accent} stopOpacity="0.9" />
        </linearGradient>
        <clipPath id={id("mouth")}>
          <ellipse cx={200} cy={297} rx={22} ry={14} />
        </clipPath>
      </defs>

      {/* Body breathes */}
      <g className="apex-motion" style={{ transformOrigin: "200px 500px", animation: "apex-breathe 4.6s ease-in-out infinite" }}>
        {isValery && (
          <path
            d="M96 235 C80 110 148 46 202 46 C258 46 322 110 304 235 C310 320 334 376 322 452 L78 452 C66 376 90 320 96 235Z"
            fill={`url(#${id("hair")})`}
          />
        )}
        <path d="M30 500 C40 424 104 398 162 384 L238 384 C296 398 360 424 370 500Z" fill={`url(#${id("cloth")})`} />
        <path d="M166 322 L166 392 C184 416 216 416 234 392 L234 322Z" fill={`url(#${id("neck")})`} />
        {isValery ? (
          <>
            <path d="M162 384 L200 452 L238 384 C222 404 178 404 162 384Z" fill={look.skin} />
            <path d="M168 394 Q200 430 232 394" fill="none" stroke={look.accent} strokeWidth={2.2} strokeLinecap="round" />
            <circle cx={200} cy={414} r={4.5} fill={look.accent} />
            <path d="M162 384 L200 452 L150 500 L96 500 C104 446 130 404 162 384Z" fill={look.cloth} opacity={0.75} />
            <path d="M238 384 L200 452 L250 500 L304 500 C296 446 270 404 238 384Z" fill={look.cloth} opacity={0.75} />
          </>
        ) : (
          <>
            <path d="M162 384 L200 430 L238 384 L226 380 L200 404 L174 380Z" fill="#e9edf2" />
            <path d="M192 412 L200 404 L208 412 L204 470 L200 478 L196 470Z" fill={look.accent} opacity={0.85} />
            <path d="M162 384 L200 440 L176 500 L84 500 C96 440 124 404 162 384Z" fill={look.cloth} />
            <path d="M238 384 L200 440 L224 500 L316 500 C304 440 276 404 238 384Z" fill={look.cloth} />
          </>
        )}
        <path d="M30 500 C40 424 104 398 162 384" fill="none" stroke={look.accent} strokeWidth={1.4} opacity={0.6} />
        <path d="M370 500 C360 424 296 398 238 384" fill="none" stroke={look.accent} strokeWidth={1.4} opacity={0.6} />

        {/* Head: state tilt, then a slow sway */}
        <g style={{ ...ease, transformOrigin: "200px 350px", transform: `rotate(${face.tilt}deg)` }}>
          <g
            className="apex-motion"
            style={{
              transformOrigin: "200px 350px",
              animation:
                mood === "confirm" && activity !== "thinking"
                  ? "apex-nod 1.1s ease-in-out 2"
                  : "apex-sway 7.5s ease-in-out infinite",
            }}
          >
            <ellipse cx={111} cy={218} rx={10} ry={22} fill={look.skin} />
            <ellipse cx={289} cy={218} rx={10} ry={22} fill={look.skin} />
            {isValery && (
              <>
                <circle cx={110} cy={246} r={5} fill={look.accent} />
                <circle cx={290} cy={246} r={5} fill={look.accent} />
              </>
            )}

            <g ref={jaw}>
              <path
                d={
                  isValery
                    ? "M200 90 C262 90 290 138 288 206 C286 268 252 338 200 346 C148 338 114 268 112 206 C110 138 138 90 200 90Z"
                    : "M200 88 C266 88 292 138 290 206 C290 270 262 334 200 350 C138 334 110 270 110 206 C108 138 134 88 200 88Z"
                }
                fill={`url(#${id("skin")})`}
              />
            </g>
            {!isValery && (
              <path
                d="M113 232 C120 300 156 346 200 352 C244 346 280 300 287 232 C278 286 250 316 226 318 C212 306 188 306 174 318 C150 316 122 286 113 232Z"
                fill={look.hair}
                opacity={0.42}
              />
            )}
            <path
              d={
                isValery
                  ? "M200 90 C262 90 290 138 288 206 C286 268 252 338 200 346 C148 338 114 268 112 206 C110 138 138 90 200 90Z"
                  : "M200 88 C266 88 292 138 290 206 C290 270 262 334 200 350 C138 334 110 270 110 206 C108 138 134 88 200 88Z"
              }
              fill="none"
              stroke={`url(#${id("rim")})`}
              strokeWidth={2}
              opacity={0.7}
            />

            {/* Cheeks warm with empathy */}
            <ellipse cx={146} cy={258} rx={24} ry={14} fill="#e0665a" style={{ ...ease, opacity: face.blush * 0.35 }} />
            <ellipse cx={254} cy={258} rx={24} ry={14} fill="#e0665a" style={{ ...ease, opacity: face.blush * 0.35 }} />

            {eye(162)}
            {eye(238)}
            {brow(-1)}
            {brow(1)}

            <path d="M201 222 C197 246 189 262 191 270 Q200 280 209 270" fill="none" stroke={look.skinDeep} strokeWidth={2.4} strokeLinecap="round" opacity={0.55} />
            <ellipse cx={200} cy={258} rx={7} ry={12} fill={look.skinLight} opacity={0.35} />

            {/* Mouth */}
            <g style={{ ...ease, transformOrigin: "200px 297px", transform: `scaleX(${1 + face.smile * 0.14})` }}>
              <g clipPath={`url(#${id("mouth")})`}>
                <ellipse ref={opening} cx={200} cy={298} rx={19} ry={0.6} fill="#2a0c0e" />
                <rect x={184} y={291} width={32} height={5} rx={2} fill="#f3ece6" opacity={0.9} />
              </g>
              <g ref={upperLip}>
                <path
                  d={`M173 ${296 - smileLift} Q187 285 200 291 Q213 285 227 ${296 - smileLift} Q200 300 173 ${296 - smileLift}Z`}
                  fill={look.lipDeep}
                />
              </g>
              <g ref={lowerLip}>
                <path
                  d={`M175 ${297 - smileLift} Q200 ${isValery ? 316 : 311} 225 ${297 - smileLift} Q200 303 175 ${297 - smileLift}Z`}
                  fill={look.lip}
                />
                <path d="M190 305 Q200 308 210 305" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.28} />
              </g>
            </g>

            {/* Hair in front */}
            {isValery ? (
              <>
                <path
                  d="M112 214 C98 118 150 62 206 62 C264 62 306 118 288 214 C284 164 262 122 216 110 C186 150 140 156 112 214Z"
                  fill={`url(#${id("hair")})`}
                />
                <path d="M216 110 C244 128 268 160 276 196" fill="none" stroke={look.hairLight} strokeWidth={2.5} opacity={0.7} strokeLinecap="round" />
              </>
            ) : (
              <path
                d="M111 188 C102 112 148 66 200 66 C252 66 298 112 289 188 C284 146 266 112 200 110 C134 112 116 146 111 188Z"
                fill={`url(#${id("hair")})`}
              />
            )}
          </g>
        </g>
      </g>
    </svg>
  );
}

function PhotoFace({ src, name, mouth, listeningLevel, activity, mood }: {
  src: string; name: string; mouth: RefObject<number>; listeningLevel?: RefObject<number>;
  activity: Activity; mood: Mood;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const blink = useBlink();
  const latest = useRef({ activity, blink });
  latest.current = { activity, blink };
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    let blinkAmount = 0;
    const tick = () => {
      shown += ((mouth.current ?? 0) - shown) * 0.24;
      blinkAmount += ((latest.current.blink ? 1 : 0) - blinkAmount) * 0.45;
      const level = latest.current.activity === "listening" ? listeningLevel?.current ?? 0 : shown;
      surface.current?.style.setProperty("--voice-level", String(level));
      const img = image.current;
      const layer = canvas.current;
      const ctx = layer?.getContext("2d");
      if (img?.complete && img.naturalWidth && layer && ctx) {
        const w = layer.width, h = layer.height;
        ctx.clearRect(0, 0, w, h);
        // Localised overlays retain the owner's actual features rather than drawing a new face.
        const patch = (x: number, y: number, width: number, height: number, scale: number) => {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse((x + width / 2) * w, (y + height / 2) * h, width * w / 2, height * h / 2, 0, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, x * img.naturalWidth, y * img.naturalHeight, width * img.naturalWidth, height * img.naturalHeight,
            x * w, (y + height * (1 - scale) / 2) * h, width * w, height * h * scale);
          ctx.restore();
        };
        if (src === "/valery-avatar.png") {
          if (blinkAmount > 0.02) {
            ctx.fillStyle = "#865538";
            for (const x of [0.324, 0.562]) {
              ctx.beginPath(); ctx.ellipse(x * w, 0.378 * h, 0.062 * w, 0.015 * h * blinkAmount, 0, 0, Math.PI * 2); ctx.fill();
            }
          }
          if (shown > 0.02) patch(0.398, 0.514, 0.216, 0.062, 1 + shown * 0.28);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [mouth, listeningLevel, src]);

  return (
    <div ref={surface} className="living-portrait" data-activity={activity} data-mood={mood}>
      <div className="portrait-aura apex-motion" aria-hidden />
      <div className="portrait-waveform" aria-hidden>
        {Array.from({ length: 48 }, (_, i) => <i key={i} style={{ "--bar": i, "--weight": 0.3 + Math.abs(Math.sin(i * 1.7)) * 0.7 } as CSSProperties} />)}
      </div>
      <div className="portrait-frame apex-motion">
        <div className="portrait-image apex-motion">
          <img ref={image} src={src} alt={name} width={768} height={1024} fetchPriority="high" className="size-full object-cover" />
          <canvas ref={canvas} width={384} height={512} aria-hidden className="portrait-features" />
          <div className="portrait-warmth" aria-hidden />
        </div>
        <div className="portrait-shimmer apex-motion" aria-hidden />
      </div>
    </div>
  );
}

const STATUS: Record<Activity, string> = {
  idle: "Ready",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
};

const MOOD_LABEL: Record<Mood, string> = {
  neutral: "",
  empathy: "Warm empathy",
  focus: "Analytical focus",
  confirm: "Loyal confirmation",
};

export function LivingCharacterStage({
  persona,
  activity,
  mood,
  mouth,
  photo,
  listeningLevel,
}: {
  persona: Persona;
  activity: Activity;
  mood: Mood;
  mouth: RefObject<number>;
  photo: string | null;
  listeningLevel?: RefObject<number>;
}) {
  const name = persona === "valery" ? "Valery" : "Lex";
  const moodLabel = activity === "thinking" || activity === "listening" ? "" : MOOD_LABEL[mood];

  return (
    <section aria-label={`${name}, ${STATUS[activity]}`} className="flex flex-col items-center">
      <div className="relative aspect-[4/5] w-[min(74vw,22rem)] sm:w-[24rem]">
        <div
          aria-hidden
          className="apex-motion absolute inset-[-12%] rounded-full blur-3xl"
          style={{
            background: "radial-gradient(closest-side, color-mix(in oklab, var(--persona) 55%, transparent), transparent)",
            animation: `apex-aura ${activity === "idle" ? 5 : 2.2}s ease-in-out infinite`,
            opacity: AURA_STRENGTH[activity],
          }}
        />
        <div
          aria-hidden
          className="absolute inset-x-[8%] top-[4%] bottom-[18%] rounded-full border border-persona/25 transition-all duration-500"
          style={{ boxShadow: `0 0 ${20 + AURA_STRENGTH[activity] * 50}px -12px var(--persona) inset` }}
        />
        <div key={persona} className="animate-in fade-in zoom-in-95 relative size-full duration-500">
          {photo ? (
            <PhotoFace src={photo} name={name} mouth={mouth} {...(listeningLevel ? { listeningLevel } : {})} activity={activity} mood={mood} />
          ) : (
            <IllustratedFace persona={persona} activity={activity} mood={mood} mouth={mouth} />
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-col items-center gap-2">
        <h1 className="font-display text-xl tracking-[0.35em] text-foreground sm:text-2xl">{name.toUpperCase()}</h1>
        <p role="status" className="glass inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] tracking-[0.18em] text-muted-foreground uppercase">
          <span
            className={`size-1.5 rounded-full bg-persona ${activity === "idle" ? "" : "animate-pulse"}`}
            aria-hidden
          />
          {STATUS[activity]}
          {moodLabel && <span className="text-persona">· {moodLabel}</span>}
        </p>
      </div>
    </section>
  );
}
