/** A landscape cut into three frames on a video timeline. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
export function StudioArt() {
  return (
    <svg aria-hidden viewBox="0 0 460 190" className="pointer-events-none absolute right-0 top-1/2 hidden w-[46%] max-w-[500px] -translate-y-1/2 md:block">
      <defs>
        <clipPath id="frames">
          {[0,1,2].map(i => <rect key={i} x={54+i*146} y="28" width="140" height="110" rx="7" />)}
        </clipPath>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#7fa4ff" /><stop offset="1" stopColor="#ffd9b0" />
        </linearGradient>
        <pattern id="ticks" width="10" height="8" patternUnits="userSpaceOnUse"><path stroke="#9db6f5" d="M1 0v5" /></pattern>
      </defs>
      <g transform="rotate(-6 220 90)">
        <g clipPath="url(#frames)">
          <path fill="url(#sky)" d="M0 0h500v150H0z" />
          <circle cx="272" cy="76" r="34" fill="#fff0d6" />
          <path fill="#6f86d9" d="M0 82L85 61L127 85L175 69L237 104L311 81L350 88L412 48L490 80V150H0Z" />
          <path fill="#4457b8" d="M0 55L88 91L135 76L200 105L260 117L344 92L395 99L470 56V150H0Z" />
          <path fill="#283a8c" d="M0 65Q136 86 210 133L266 141Q377 69 490 95V150H0Z" />
          <path fill="#17245c" d="M0 94Q121 98 186 145H0ZM295 150L394 103L490 84V150Z" />
          <path fill="none" stroke="#33479c" strokeWidth="2" d="M140 50l6 3 6-5m10 11 4 2 5-4m149-5 5 3 6-4" />
        </g>
        <path fill="url(#ticks)" d="M54 145h410v9H54z" />
        <path stroke="#7ee0f5" strokeWidth="2" d="M224 17v145" />
        <path fill="#7ee0f5" d="M217 12h14v9l-7 6-7-6z" />
      </g>
    </svg>
  )
}
