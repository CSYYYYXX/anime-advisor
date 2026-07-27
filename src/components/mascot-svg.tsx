export type MascotPose = "thinking" | "searching" | "sorting" | "writing" | "cheering";

// Hand-drawn SVG mascot ("参谋小姐"). Poses are driven entirely by CSS on
// .mascot-figure.pose-*; the right arm has one pre-drawn variant per gesture.
export function MascotSvg({ pose }: { pose: MascotPose }) {
  return (
    <div className={`mascot-figure pose-${pose}`} aria-hidden="true">
      <svg viewBox="0 0 220 340" xmlns="http://www.w3.org/2000/svg">
        <g className="m-hair-back">
          <path d="M110,24 C68,24 44,58 44,100 C44,138 60,158 74,164 L146,164 C160,158 176,138 176,100 C176,58 152,24 110,24 Z" fill="#eef3f1" stroke="#202724" strokeWidth="3" />
          <path d="M52,96 C48,126 50,148 42,170 C40,176 46,182 51,177 C61,167 65,138 64,110 Z" fill="#eef3f1" stroke="#202724" strokeWidth="3" strokeLinejoin="round" />
          <path d="M168,96 C172,126 170,148 178,170 C180,176 174,182 169,177 C159,167 155,138 156,110 Z" fill="#eef3f1" stroke="#202724" strokeWidth="3" strokeLinejoin="round" />
        </g>
        <g className="m-body">
          <rect x="103" y="140" width="14" height="16" fill="#f7d9c4" stroke="#202724" strokeWidth="2.5" />
          <rect x="88" y="270" width="13" height="36" fill="#3a423e" stroke="#202724" strokeWidth="2.5" />
          <rect x="119" y="270" width="13" height="36" fill="#3a423e" stroke="#202724" strokeWidth="2.5" />
          <rect x="83" y="303" width="23" height="13" rx="5" fill="#202724" />
          <rect x="115" y="303" width="23" height="13" rx="5" fill="#202724" />
          <path d="M110,152 C88,152 76,162 72,178 C66,202 64,232 62,258 C61,266 66,270 74,270 L146,270 C154,270 159,266 158,258 C156,232 154,202 148,178 C144,162 132,152 110,152 Z" fill="#202724" stroke="#202724" strokeWidth="3" />
          <path d="M92,153 L110,178 L128,153 C121,149 99,149 92,153 Z" fill="#fffefa" stroke="#202724" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M110,172 L95,163 L97,180 Z" fill="#d94f3d" stroke="#202724" strokeWidth="2" strokeLinejoin="round" />
          <path d="M110,172 L125,163 L123,180 Z" fill="#d94f3d" stroke="#202724" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="110" cy="172" r="3.6" fill="#a93629" stroke="#202724" strokeWidth="2" />
          <path d="M70,198 L150,198 L151,210 L69,210 Z" fill="#d94f3d" stroke="#202724" strokeWidth="2.5" />
          <circle cx="133" cy="230" r="11" fill="#c69124" stroke="#202724" strokeWidth="2.5" />
          <text x="133" y="234.5" textAnchor="middle" fontFamily="serif" fontWeight="900" fontSize="12" fill="#202724">参</text>
        </g>
        <g className="m-arm-left">
          <g transform="rotate(-6 90 230)">
            <rect x="66" y="198" width="48" height="66" rx="3" fill="#a4762a" stroke="#202724" strokeWidth="3" />
            <rect x="72" y="208" width="36" height="50" fill="#fffefa" stroke="#202724" strokeWidth="2" />
            <line x1="77" y1="220" x2="103" y2="220" stroke="#b9bdb7" strokeWidth="2" />
            <line x1="77" y1="230" x2="103" y2="230" stroke="#b9bdb7" strokeWidth="2" />
            <line x1="77" y1="240" x2="97" y2="240" stroke="#b9bdb7" strokeWidth="2" />
            <rect x="81" y="192" width="18" height="9" rx="2" fill="#202724" />
          </g>
          <path d="M78,170 C72,182 70,196 72,214" fill="none" stroke="#202724" strokeWidth="19" strokeLinecap="round" />
          <path d="M78,170 C72,182 70,196 72,214" fill="none" stroke="#fffefa" strokeWidth="13" strokeLinecap="round" />
          <circle cx="72" cy="219" r="8" fill="#f7d9c4" stroke="#202724" strokeWidth="2.5" />
        </g>
        <g className="m-armR">
          <g className="m-arv arv-down">
            <path d="M142,170 C148,182 150,196 148,216" fill="none" stroke="#202724" strokeWidth="19" strokeLinecap="round" />
            <path d="M142,170 C148,182 150,196 148,216" fill="none" stroke="#fffefa" strokeWidth="13" strokeLinecap="round" />
            <g transform="rotate(-32 148 222)">
              <rect x="134" y="219" width="30" height="6" rx="2.5" fill="#d94f3d" stroke="#202724" strokeWidth="2" />
              <path d="M164,219 L172,222 L164,225 Z" fill="#c69124" stroke="#202724" strokeWidth="1.5" />
            </g>
            <circle cx="148" cy="221" r="8" fill="#f7d9c4" stroke="#202724" strokeWidth="2.5" />
          </g>
          <g className="m-arv arv-chin">
            <path d="M142,170 C152,178 156,192 152,204 C144,196 132,148 121,139" fill="none" stroke="#202724" strokeWidth="19" strokeLinecap="round" />
            <path d="M142,170 C152,178 156,192 152,204 C144,196 132,148 121,139" fill="none" stroke="#fffefa" strokeWidth="13" strokeLinecap="round" />
            <circle cx="120" cy="137" r="8" fill="#f7d9c4" stroke="#202724" strokeWidth="2.5" />
          </g>
          <g className="m-arv arv-hold">
            <path d="M142,170 C151,177 154,185 152,193 C147,199 132,203 120,204" fill="none" stroke="#202724" strokeWidth="17" strokeLinecap="round" />
            <path d="M142,170 C151,177 154,185 152,193 C147,199 132,203 120,204" fill="none" stroke="#fffefa" strokeWidth="11" strokeLinecap="round" />
            <circle cx="117" cy="204" r="7.5" fill="#f7d9c4" stroke="#202724" strokeWidth="2.5" />
          </g>
          <g className="m-arv arv-write">
            <path d="M142,170 C151,177 154,185 152,193 C146,200 130,204 116,206" fill="none" stroke="#202724" strokeWidth="17" strokeLinecap="round" />
            <path d="M142,170 C151,177 154,185 152,193 C146,200 130,204 116,206" fill="none" stroke="#fffefa" strokeWidth="11" strokeLinecap="round" />
            <g transform="rotate(32 112 207)">
              <rect x="96" y="204" width="27" height="6" rx="2.5" fill="#d94f3d" stroke="#202724" strokeWidth="2" />
              <path d="M96,204 L88,207 L96,210 Z" fill="#c69124" stroke="#202724" strokeWidth="1.5" />
            </g>
            <circle cx="113" cy="206" r="7.5" fill="#f7d9c4" stroke="#202724" strokeWidth="2.5" />
          </g>
        </g>
        <g className="m-paper p1"><rect x="150" y="182" width="22" height="28" rx="2" fill="#fffefa" stroke="#202724" strokeWidth="2" transform="rotate(12 161 196)" /></g>
        <g className="m-paper p2"><rect x="170" y="200" width="20" height="26" rx="2" fill="#fffefa" stroke="#202724" strokeWidth="2" transform="rotate(-9 180 213)" /></g>
        <g className="m-head">
          <path className="m-ahoge" d="M108,42 C100,24 114,12 121,20 C126,26 117,27 115,31 C113,35 116,38 111,41" fill="none" stroke="#202724" strokeWidth="3" strokeLinecap="round" />
          <path d="M58,98 C58,64 80,44 110,44 C140,44 162,64 162,98 C162,122 146,142 110,146 C74,142 58,122 58,98 Z" fill="#f7d9c4" stroke="#202724" strokeWidth="3" />
          <ellipse cx="80" cy="123" rx="7.5" ry="4" fill="#f3a893" opacity=".55" />
          <ellipse cx="140" cy="123" rx="7.5" ry="4" fill="#f3a893" opacity=".55" />
          <path className="m-mouth-idle" d="M103,129 Q110,135 117,129" fill="none" stroke="#202724" strokeWidth="2.5" strokeLinecap="round" />
          <path className="m-mouth-open" d="M101,127 C104,138 116,138 119,127 C113,130 107,130 101,127 Z" fill="#b8442f" stroke="#202724" strokeWidth="2.5" strokeLinejoin="round" />
          <MascotEye x={86} />
          <MascotEye x={134} />
          <path d="M75,86 C80,82.5 90,82.5 95,85" fill="none" stroke="#202724" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M125,85 C130,82.5 140,82.5 145,86" fill="none" stroke="#202724" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M58,98 C56,58 82,38 110,38 C138,38 164,58 162,98 C157,88 152,80 147,70 C141,85 133,89 127,77 C121,91 111,93 105,79 C99,92 88,92 83,77 C77,88 70,86 66,73 C62,82 60,90 58,98 Z" fill="#eef3f1" stroke="#202724" strokeWidth="3" strokeLinejoin="round" />
          <g transform="rotate(18 80 66)"><rect x="70" y="63.5" width="19" height="5" rx="2.5" fill="#d94f3d" stroke="#202724" strokeWidth="2" /></g>
          <g transform="rotate(-18 80 66)"><rect x="70" y="63.5" width="19" height="5" rx="2.5" fill="#d94f3d" stroke="#202724" strokeWidth="2" /></g>
        </g>
        <path className="m-spark s1" d="M48,54 L49.8,59.2 L55,61 L49.8,62.8 L48,68 L46.2,62.8 L41,61 L46.2,59.2 Z" fill="#c69124" stroke="#202724" strokeWidth="1.5" />
        <path className="m-spark s2" d="M176,40 L177.8,45.2 L183,47 L177.8,48.8 L176,54 L174.2,48.8 L169,47 L174.2,45.2 Z" fill="#c69124" stroke="#202724" strokeWidth="1.5" />
        <path className="m-spark s3" d="M186,118 L187.8,123.2 L193,125 L187.8,126.8 L186,132 L184.2,126.8 L179,125 L184.2,123.2 Z" fill="#c69124" stroke="#202724" strokeWidth="1.5" />
        <path className="m-sweat" d="M168,80 C172,86 172,91 168,93 C164,91 164,86 168,80 Z" fill="#9fd0d9" stroke="#202724" strokeWidth="2" />
      </svg>
    </div>
  );
}

function MascotEye({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 106)`}>
      <g className="m-eye-open">
        <ellipse cx="0" cy="0" rx="10.5" ry="12.5" fill="#fffefa" />
        <circle cx="0" cy="1" r="7.6" fill="#257d75" />
        <circle cx="0" cy="1" r="3.7" fill="#17211e" />
        <circle cx="-3" cy="-2.6" r="2.7" fill="#fffefa" />
        <circle cx="2.6" cy="4" r="1.3" fill="#fffefa" opacity=".85" />
        <path d="M-12,-6 C-8,-13.5 8,-13.5 12,-6" fill="none" stroke="#202724" strokeWidth="3.6" strokeLinecap="round" />
        <path d="M-9,10.5 C-4,13.5 4,13.5 9,10.5" fill="none" stroke="#202724" strokeWidth="2" strokeLinecap="round" opacity=".75" />
        <rect className="m-lid" x="-12" y="-13.5" width="24" height="17" fill="#f7d9c4" />
      </g>
      <path className="m-eye-happy" d="M-10,3 C-5,-6 5,-6 10,3" fill="none" stroke="#202724" strokeWidth="3.6" strokeLinecap="round" />
    </g>
  );
}
