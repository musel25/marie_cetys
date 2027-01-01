import { useId, useState, type ReactNode } from "react";

/*
 * One small drawing per rule that is easier to see than to read. Each drawing uses its own numbers, so it never
 * shows the answer to an exercise of the same section. The caption says in words what the drawing shows.
 */

const num = (value: number) => String(value).replace("-", "−");

function Figure({ label, caption, width = 360, height, children, controls, wide = false }: {
  label: string; caption: ReactNode; width?: number; height: number; children: ReactNode; controls?: ReactNode; wide?: boolean;
}) {
  return <figure className={`rule-figure ${wide ? "rule-figure-wide" : ""}`}>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} style={{ maxInlineSize: `min(25rem, ${width * 1.25}px)` }}>{children}</svg>
    {controls}
    <figcaption>{caption}</figcaption>
  </figure>;
}

function Slider({ label, value, min, max, step = 1, text, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; text: string; onChange: (value: number) => void;
}) {
  const id = useId();
  return <div className="figure-slider">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={event => onChange(Number(event.target.value))} />
    <output htmlFor={id}>{text}</output>
  </div>;
}

function NumberLine({ from, to, x, y = 50 }: { from: number; to: number; x: (value: number) => number; y?: number }) {
  return <g>
    <line className="fig-axis" x1={x(from) - 14} x2={x(to) + 14} y1={y} y2={y} />
    {Array.from({ length: to - from + 1 }, (_, index) => from + index).map(value => <g key={value}>
      <line className="fig-axis" x1={x(value)} x2={x(value)} y1={y - 5} y2={y + 5} />
      <text className={`fig-small ${value === 0 ? "fig-bold" : ""}`} x={x(value)} y={y + 21}>{num(value)}</text>
    </g>)}
  </g>;
}

function Distance() {
  const [value, setValue] = useState(-3);
  const x = (n: number) => 180 + n * 27;
  const distance = Math.abs(value);
  return <Figure height={86} label={`Recta numérica. El punto está en ${num(value)}, a ${distance} unidades del cero.`}
    caption={<>{num(value)} está a <strong>{distance}</strong> {distance === 1 ? "unidad" : "unidades"} del cero, así que <span className="fig-nowrap">|{num(value)}| = {distance}</span>. Más a la derecha es mayor.</>}
    controls={<Slider label="Mueve el punto" value={value} min={-6} max={6} text={num(value)} onChange={setValue} />}>
    <NumberLine from={-6} to={6} x={x} />
    <path className="fig-main" d={`M${x(0)} 50V28H${x(value)}V50`} />
    <text className="fig-label" x={(x(0) + x(value)) / 2} y={20}>{distance}</text>
    <circle className="fig-dot" cx={x(value)} cy={50} r={7} />
  </Figure>;
}

function FractionBars() {
  const bar = (y: number, parts: number, filled: number, tone: string, label: string, groups = 1) => <g>
    {Array.from({ length: parts }, (_, index) => <rect key={index} className={index < filled ? tone : "fig-empty"}
      x={70 + index * 270 / parts} y={y} width={270 / parts} height={24} />)}
    {groups > 1 && Array.from({ length: groups - 1 }, (_, index) => <line key={index} className="fig-strong" x1={70 + (index + 1) * 270 / groups} x2={70 + (index + 1) * 270 / groups} y1={y} y2={y + 24} />)}
    <text className="fig-label" x={34} y={y + 17}>{label}</text>
  </g>;
  return <Figure height={142} label="Barras de fracciones. Un cuarto es igual a tres doceavos. Dos tercios es igual a ocho doceavos."
    caption="Con partes del mismo tamaño ya puedes sumar o comparar: 3/12 + 8/12 = 11/12.">
    {bar(4, 4, 1, "fig-a", "1/4")}{bar(34, 12, 3, "fig-a", "3/12", 4)}
    {bar(80, 3, 2, "fig-b", "2/3")}{bar(110, 12, 8, "fig-b", "8/12", 3)}
  </Figure>;
}

function FlipInequality() {
  const [flipped, setFlipped] = useState(false);
  const x = (n: number) => 180 + n * 27;
  const [a, b] = flipped ? [-1, -4] : [1, 4];
  return <Figure height={80} label={flipped ? "Recta numérica. Menos uno queda a la derecha de menos cuatro." : "Recta numérica. Uno queda a la izquierda de cuatro."}
    caption={flipped ? <>Ahora <strong>−1 &gt; −4</strong>. Al multiplicar por −1, los puntos cambian de lado del cero y su orden se invierte.</>
      : <><strong>1 &lt; 4</strong>: el 1 queda a la izquierda del 4.</>}
    controls={<button type="button" className="button secondary" aria-pressed={flipped} onClick={() => setFlipped(!flipped)}>{flipped ? "Volver a los positivos" : "Multiplicar por −1"}</button>}>
    <NumberLine from={-6} to={6} x={x} y={40} />
    <circle className="fig-dot fig-move" cx={0} cy={40} r={7} style={{ transform: `translateX(${x(a)}px)` }} />
    <circle className="fig-dot fig-dot-b fig-move" cx={0} cy={40} r={7} style={{ transform: `translateX(${x(b)}px)` }} />
    <text className="fig-label fig-move" x={0} y={24} style={{ transform: `translateX(${x(a)}px)` }}>{num(a)}</text>
    <text className="fig-label fig-move" x={0} y={24} style={{ transform: `translateX(${x(b)}px)` }}>{num(b)}</text>
  </Figure>;
}

function LimitLine() {
  const x = (n: number) => 180 + n * 27;
  const row = (y: number, closed: boolean, label: string) => <g>
    <NumberLine from={-6} to={6} x={x} y={y} />
    <line className="fig-main" x1={x(2)} x2={x(6) + 12} y1={y} y2={y} />
    <circle className={closed ? "fig-dot" : "fig-dot-open"} cx={x(2)} cy={y} r={7} />
    <text className="fig-label fig-start" x={4} y={y - 16}>{label}</text>
  </g>;
  return <Figure height={142} label="Dos rectas numéricas. En x mayor o igual que 2 el punto 2 está relleno. En x mayor que 2 el punto 2 está vacío."
    caption="«Al menos 2» incluye el 2: punto relleno. «Más de 2» no lo incluye: punto vacío.">
    {row(36, true, "x ≥ 2")}{row(108, false, "x > 2")}
  </Figure>;
}

function AreaModel() {
  const cell = (x: number, y: number, w: number, h: number, tone: string, text: string) => <g>
    <rect className={tone} x={x} y={y} width={w} height={h} /><text className="fig-label" x={x + w / 2} y={y + h / 2 + 5}>{text}</text>
  </g>;
  return <Figure height={168} width={300} label="Rectángulo de lados x más 4 y x más 1, dividido en cuatro partes: x cuadrada, 4x, x y 4."
    caption="El producto (x + 4)(x + 1) son las cuatro áreas: x² + 4x + x + 4 = x² + 5x + 4.">
    {cell(50, 28, 110, 90, "fig-a", "x²")}{cell(160, 28, 96, 90, "fig-b", "4x")}
    {cell(50, 118, 110, 40, "fig-b", "x")}{cell(160, 118, 96, 40, "fig-c", "4")}
    <text className="fig-label" x={105} y={18}>x</text><text className="fig-label" x={208} y={18}>4</text>
    <text className="fig-label" x={30} y={78}>x</text><text className="fig-label" x={30} y={143}>1</text>
  </Figure>;
}

function Plane({ x, y, size, unit, children }: { x: number; y: number; size: number; unit: number; children: ReactNode }) {
  const half = size / 2;
  const lines = Math.floor(half / unit);
  return <svg x={x} y={y} width={size} height={size} viewBox={`${-half} ${-half} ${size} ${size}`} overflow="hidden">
    {Array.from({ length: lines * 2 + 1 }, (_, index) => (index - lines) * unit).map(at => <g key={at}>
      <line className="fig-grid" x1={at} x2={at} y1={-half} y2={half} /><line className="fig-grid" y1={at} y2={at} x1={-half} x2={half} />
    </g>)}
    <line className="fig-axis" x1={-half} x2={half} y1={0} y2={0} /><line className="fig-axis" y1={-half} y2={half} x1={0} x2={0} />
    {children}
  </svg>;
}

function Slope() {
  const [slope, setSlope] = useState(2);
  const unit = 18;
  const end = { x: 2 * unit, y: -2 * slope * unit };
  const word = slope > 0 ? "sube" : slope < 0 ? "baja" : "no cambia";
  return <Figure height={200} width={200} label={`Recta que pasa por el origen con pendiente ${num(slope)}.`}
    caption={<>Al avanzar 2, la recta {word}{slope !== 0 && <> {Math.abs(2 * slope)}</>}. Pendiente = {num(2 * slope)} ÷ 2 = <strong>{num(slope)}</strong>.</>}
    controls={<Slider label="Cambia la pendiente" value={slope} min={-2} max={2} step={0.5} text={num(slope)} onChange={setSlope} />}>
    <Plane x={0} y={0} size={200} unit={unit}>
      <line className="fig-main" x1={-100} x2={100} y1={100 * slope} y2={-100 * slope} />
      <path className="fig-second" d={`M0 0H${end.x}V${end.y}`} />
      <circle className="fig-dot" cx={0} cy={0} r={5} /><circle className="fig-dot" cx={end.x} cy={end.y} r={5} />
    </Plane>
  </Figure>;
}

function VerticalTest() {
  return <Figure height={178} width={330} label="Dos gráficas. Una recta vertical corta la parábola en un punto y el círculo en dos puntos."
    caption="Si una recta vertical toca la gráfica en dos puntos, una entrada tiene dos salidas: no es función.">
    <Plane x={0} y={0} size={150} unit={18}><path className="fig-main" d="M-72 -81Q0 185 72 -81" /><line className="fig-second" x1={36} x2={36} y1={-75} y2={75} /><circle className="fig-dot" cx={36} cy={18} r={5} /></Plane>
    <Plane x={180} y={0} size={150} unit={18}><circle className="fig-main" r={54} /><line className="fig-second" x1={27} x2={27} y1={-75} y2={75} /><circle className="fig-dot" cx={27} cy={-46.8} r={5} /><circle className="fig-dot" cx={27} cy={46.8} r={5} /></Plane>
    <text className="fig-label" x={75} y={170}>Sí es función</text><text className="fig-label" x={255} y={170}>No es función</text>
  </Figure>;
}

function Midpoint() {
  return <Figure height={170} width={240} label="Segmento entre los puntos 1, 1 y 7, 5, con su punto medio en 4, 3."
    caption="Punto medio: promedia cada coordenada, (4, 3). Distancia: el cateto mide 6 en horizontal y 4 en vertical; usa Pitágoras.">
    {Array.from({ length: 9 }, (_, i) => <line key={i} className="fig-grid" x1={24 + i * 24} x2={24 + i * 24} y1={4} y2={148} />)}
    {Array.from({ length: 7 }, (_, i) => <line key={i} className="fig-grid" y1={148 - i * 24} y2={148 - i * 24} x1={24} x2={216} />)}
    <path className="fig-axis" d="M24 4V148H216" />
    <path className="fig-second" d="M48 124H192V28" /><line className="fig-main" x1={48} y1={124} x2={192} y2={28} />
    {[[48, 124], [120, 76], [192, 28]].map(([x, y]) => <circle key={x} className={x === 120 ? "fig-dot fig-dot-b" : "fig-dot"} cx={x} cy={y} r={5} />)}
    <text className="fig-small" x={50} y={143}>(1, 1)</text><text className="fig-label" x={98} y={68}>(4, 3)</text><text className="fig-small" x={188} y={18}>(7, 5)</text>
    <text className="fig-small" x={120} y={138}>6</text><text className="fig-small" x={204} y={80}>4</text>
  </Figure>;
}

function LinePairs() {
  const names = ["Se cruzan", "Paralelas", "Coinciden"];
  const answers = ["1 solución", "0 soluciones", "Infinitas"];
  return <Figure height={150} width={340} label="Tres pares de rectas: unas se cruzan en un punto, otras son paralelas y otras son la misma recta."
    caption="Pendientes distintas: se cruzan. Misma pendiente y distinto corte: paralelas. Todo igual: es la misma recta.">
    {[0, 1, 2].map(index => <g key={index}>
      <Plane x={index * 120} y={0} size={100} unit={14}>
        <line className="fig-main" x1={-50} y1={index === 0 ? 50 : 36} x2={50} y2={index === 0 ? -50 : -36} transform={index === 1 ? "translate(0 -14)" : undefined} />
        <line className="fig-second" x1={-50} y1={index === 0 ? -30 : 36} x2={50} y2={index === 0 ? 30 : -36} transform={index === 1 ? "translate(0 18)" : undefined} />
        {index === 0 && <circle className="fig-dot" r={5} />}
      </Plane>
      <text className="fig-label" x={index * 120 + 50} y={120}>{names[index]}</text><text className="fig-small" x={index * 120 + 50} y={138}>{answers[index]}</text>
    </g>)}
  </Figure>;
}

function Parallels() {
  const [angle, setAngle] = useState(65);
  const radians = angle * Math.PI / 180;
  const shift = 80 / Math.tan(radians) / 2;
  const top = { x: 165 + shift, y: 45 };
  const bottom = { x: 165 - shift, y: 125 };
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const arc = (p: { x: number; y: number }, from: number, to: number, tone: string) => {
    const at = (deg: number) => `${p.x + 20 * Math.cos(deg * Math.PI / 180)} ${p.y - 20 * Math.sin(deg * Math.PI / 180)}`;
    return <path className={tone} d={`M${p.x} ${p.y}L${at(from)}A20 20 0 0 0 ${at(to)}Z`} />;
  };
  const text = (p: { x: number; y: number }, middle: number, value: number) => <text className="fig-small fig-bold"
    x={p.x + 38 * Math.cos(middle * Math.PI / 180)} y={p.y - 34 * Math.sin(middle * Math.PI / 180) + 5}>{value}°</text>;
  return <Figure height={170} width={330} label={`Dos rectas paralelas cortadas por otra recta. Los ángulos miden ${angle} y ${180 - angle} grados.`}
    caption={<>Mismo color, misma medida: <strong>{angle}°</strong>. Colores distintos suman 180°: {angle}° + {180 - angle}° = 180°.</>}
    controls={<Slider label="Inclina la recta" value={angle} min={40} max={140} step={5} text={`${angle}°`} onChange={setAngle} />}>
    {[top, bottom].map(p => <g key={p.y}>
      {arc(p, 0, angle, "fig-a")}{arc(p, angle, 180, "fig-b")}{arc(p, 180, 180 + angle, "fig-a")}{arc(p, 180 + angle, 360, "fig-b")}
      {text(p, angle / 2, angle)}{text(p, angle + (180 - angle) / 2, 180 - angle)}
      <line className="fig-strong" x1={20} x2={310} y1={p.y} y2={p.y} />
    </g>)}
    <line className="fig-main" x1={bottom.x - dx * 40} y1={bottom.y + dy * 40} x2={top.x + dx * 40} y2={top.y - dy * 40} />
  </Figure>;
}

function ExteriorAngle() {
  return <Figure height={150} width={310} label="Triángulo con ángulos interiores de 50, 70 y 60 grados. El ángulo exterior junto al de 60 mide 120 grados."
    caption="El ángulo exterior (120°) es la suma de los dos interiores lejanos: 50° + 70°. También completa 180° con el de 60°.">
    <path className="fig-b" d="M200 122L228 122A28 28 0 0 0 186 97.8Z" />
    <path className="fig-strong fig-none" d="M30 122L134 8L200 122Z" /><line className="fig-strong" x1={200} x2={292} y1={122} y2={122} />
    <text className="fig-label" x={60} y={114}>50°</text><text className="fig-label" x={134} y={42}>70°</text><text className="fig-label" x={170} y={114}>60°</text>
    <text className="fig-label" x={240} y={98}>120°</text>
  </Figure>;
}

function Pythagoras() {
  return <Figure height={212} width={270} label="Triángulo rectángulo de catetos 8 y 6 con hipotenusa 10, y el área del cuadrado de cada lado: 64, 36 y 100."
    caption="64 + 36 = 100. Para la hipotenusa, suma. Para un cateto, resta: 100 − 64 = 36.">
    <path className="fig-b" d="M96 132L168 78L114 6L42 60Z" /><rect className="fig-c" x={96} y={132} width={72} height={72} /><rect className="fig-c" x={168} y={78} width={54} height={54} />
    <path className="fig-a" d="M96 132H168V78Z" /><path className="fig-strong fig-none" d="M158 132V122H168" />
    <text className="fig-label" x={105} y={74}>100</text><text className="fig-label" x={132} y={180}>64</text><text className="fig-label" x={199} y={110}>36</text>
    <text className="fig-small" x={134} y={148}>8</text><text className="fig-small" x={177} y={110}>6</text><text className="fig-small fig-bold" x={124} y={98}>10</text>
  </Figure>;
}

function PerimeterArea() {
  return <Figure height={140} width={320} label="Dos rectángulos de 7 por 3. En uno se marca el borde y en el otro se cuentan los cuadros del interior."
    caption="El borde se mide en centímetros: 7 + 3 + 7 + 3 = 20 cm. La superficie se cuenta en cuadros: 7 × 3 = 21 cm².">
    <rect className="fig-main fig-none" x={12} y={28} width={126} height={54} />
    {Array.from({ length: 21 }, (_, i) => <rect key={i} className="fig-a" x={180 + (i % 7) * 18} y={28 + Math.floor(i / 7) * 18} width={18} height={18} />)}
    {[75, 243].map(x => <text key={x} className="fig-small" x={x} y={20}>7 cm</text>)}<text className="fig-small" x={158} y={60}>3 cm</text>
    <text className="fig-label" x={75} y={108}>Perímetro</text><text className="fig-small" x={75} y={126}>20 cm</text>
    <text className="fig-label" x={243} y={108}>Área</text><text className="fig-small" x={243} y={126}>21 cm²</text>
  </Figure>;
}

function Sector() {
  const [angle, setAngle] = useState(120);
  const radians = angle * Math.PI / 180;
  const end = `${110 + 72 * Math.cos(radians)} ${86 - 72 * Math.sin(radians)}`;
  const large = angle > 180 ? 1 : 0;
  const divisor = (a: number, b: number): number => b ? divisor(b, a % b) : a;
  const common = divisor(angle, 360);
  return <Figure height={172} width={220} label={`Círculo con un sector de ${angle} grados y el arco que lo limita.`}
    caption={<>{angle}° es {angle / common}/{360 / common} del círculo. El <strong>arco</strong> es esa fracción de la circunferencia (2πr). El <strong>sector</strong> es esa fracción del área (πr²).</>}
    controls={<Slider label="Abre el ángulo" value={angle} min={30} max={330} step={30} text={`${angle}°`} onChange={setAngle} />}>
    <circle className="fig-empty" cx={110} cy={86} r={72} />
    <path className="fig-a" d={`M110 86H182A72 72 0 ${large} 0 ${end}Z`} />
    <path className="fig-main" d={`M182 86A72 72 0 ${large} 0 ${end}`} />
    <text className="fig-label" x={146} y={102}>r</text>
  </Figure>;
}

function Solids() {
  return <Figure height={158} width={350} label="Prisma y cilindro con dos bases iguales. Pirámide y cono con una base y un vértice."
    caption="Dos bases iguales: prisma o cilindro. Una base y una punta: pirámide o cono.">
    <path className="fig-a" d="M14 104L38 90H78L54 104Z" /><path className="fig-a" d="M14 46L38 32H78L54 46Z" /><path className="fig-strong fig-none" d="M14 46V104H54L78 90V32M54 104V46" />
    <ellipse className="fig-a" cx={133} cy={97} rx={31} ry={10} /><ellipse className="fig-a" cx={133} cy={37} rx={31} ry={10} /><path className="fig-strong fig-none" d="M102 37V97M164 37V97" />
    <path className="fig-b" d="M186 104L210 88H254L230 104Z" /><path className="fig-strong fig-none" d="M220 24L186 104H230ZM220 24L230 104L254 88Z" />
    <ellipse className="fig-b" cx={308} cy={97} rx={32} ry={10} /><path className="fig-strong fig-none" d="M276 97L308 24L340 97" />
    {[[46, "Prisma"], [133, "Cilindro"], [220, "Pirámide"], [308, "Cono"]].map(([x, name]) => <text key={name} className="fig-label" x={x} y={132}>{name}</text>)}
    {[[89, "Dos bases"], [264, "Una base y un vértice"]].map(([x, name]) => <text key={name} className="fig-small" x={x} y={152}>{name}</text>)}
  </Figure>;
}

function ThirdOfVolume() {
  return <Figure height={140} width={330} label="Un cilindro se llena con el agua de tres conos de la misma base y la misma altura."
    caption="Con la misma base y la misma altura, caben 3 conos en un cilindro. Por eso el cono lleva ÷ 3.">
    {[0, 1, 2].map(i => <g key={i}><ellipse className="fig-b" cx={36 + i * 66} cy={34} rx={28} ry={9} /><path className="fig-strong fig-none" d={`M${8 + i * 66} 34L${36 + i * 66} 112L${64 + i * 66} 34`} /></g>)}
    <text className="fig-label" x={222} y={78}>=</text>
    <path className="fig-b" d="M252 34V103A28 9 0 0 0 308 103V34Z" /><ellipse className="fig-c" cx={280} cy={34} rx={28} ry={9} />
    <text className="fig-label" x={102} y={134}>3 conos</text><text className="fig-label" x={280} y={134}>1 cilindro</text>
  </Figure>;
}

function DotPlot() {
  const data = [2, 2, 2, 4, 5, 7, 13];
  const x = (n: number) => 14 + n * 24;
  const seen = new Map<number, number>();
  return <Figure height={112} width={350} label="Puntos en 2, 2, 2, 4, 5, 7 y 13. La moda es 2, la mediana es 4 y la media es 5."
    caption="Moda 2: el más repetido. Mediana 4: el de en medio, ya en orden. Media 5: la suma (35) entre 7 datos. El 13 jala la media, no la mediana.">
    <line className="fig-axis" x1={4} x2={346} y1={66} y2={66} />
    {data.map((value, index) => { const level = seen.get(value) ?? 0; seen.set(value, level + 1);
      return <circle key={index} className={index === 3 ? "fig-dot fig-dot-b" : "fig-dot"} cx={x(value)} cy={56 - level * 17} r={7} />; })}
    {[2, 4, 5, 7, 13].map(value => <text key={value} className="fig-small" x={x(value)} y={83}>{value}</text>)}
    <text className="fig-label" x={x(2)} y={103}>moda</text><text className="fig-label" x={x(4)} y={40}>mediana</text><text className="fig-label" x={x(5)} y={103}>media</text>
  </Figure>;
}

function Urn() {
  const [replace, setReplace] = useState(false);
  const balls = replace ? ["a", "a", "a", "b", "b"] : ["a", "a", "b", "b"];
  return <Figure height={104} width={330} label={`Bolsa con 3 fichas verdes y 2 moradas. En la segunda extracción quedan ${balls.length} fichas.`}
    caption={replace ? <>La ficha regresa: la segunda vez la bolsa está igual. Verde y verde: 3/5 × 3/5 = <strong>9/25</strong>.</>
      : <>La ficha no regresa: queda una verde menos y una ficha menos. Verde y verde: 3/5 × 2/4 = <strong>3/10</strong>.</>}
    controls={<div className="segmented" role="group" aria-label="Después de sacar la primera ficha">
      <button type="button" aria-pressed={!replace} onClick={() => setReplace(false)}>Sin reemplazo</button>
      <button type="button" aria-pressed={replace} onClick={() => setReplace(true)}>Con reemplazo</button></div>}>
    {[["a", "a", "a", "b", "b"], balls].map((items, bag) => <g key={bag}>
      <rect className="fig-empty" x={4 + bag * 172} y={6} width={150} height={56} rx={10} />
      {items.map((tone, index) => <circle key={index} className={tone === "a" ? "fig-dot" : "fig-dot fig-dot-b"} cx={24 + bag * 172 + index * 27} cy={34} r={10} />)}
      <text className="fig-label" x={79 + bag * 172} y={82}>{bag === 0 ? "1.ª ficha" : "2.ª ficha"}</text>
      <text className="fig-small" x={79 + bag * 172} y={99}>{bag === 0 ? "3 verdes de 5" : `${replace ? 3 : 2} verdes de ${items.length}`}</text>
    </g>)}
  </Figure>;
}

function Roots() {
  const rows = [["b² − 4ac > 0", "2 soluciones", 30], ["b² − 4ac = 0", "1 solución", 0], ["b² − 4ac < 0", "0 reales", -22]] as const;
  return <Figure height={150} width={340} label="Tres parábolas: una corta el eje x en dos puntos, otra lo toca en uno y otra no lo toca."
    caption="Las soluciones reales son los puntos donde la parábola toca el eje x.">
    {rows.map(([rule, text, drop], index) => <g key={rule}>
      <svg x={index * 120} y={0} width={100} height={100} viewBox="-50 -60 100 100" overflow="hidden">
        <line className="fig-axis" x1={-50} x2={50} y1={0} y2={0} />
        <path className="fig-main" d={`M-40 ${drop - 64}Q0 ${drop + 64} 40 ${drop - 64}`} />
        {drop > 0 && [-27.4, 27.4].map(x => <circle key={x} className="fig-dot" cx={x} cy={0} r={5} />)}{drop === 0 && <circle className="fig-dot" r={5} />}
      </svg>
      <text className="fig-small fig-bold" x={index * 120 + 50} y={120}>{rule}</text><text className="fig-small" x={index * 120 + 50} y={138}>{text}</text>
    </g>)}
  </Figure>;
}

function ArrowHead({ id }: { id: string }) {
  return <marker id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path className="fig-head" d="M0 0L8 4L0 8Z" /></marker>;
}

function Conditional() {
  const id = useId();
  const box = (x: number, y: number, text: string, tone: string) => <g><rect className={tone} x={x} y={y} width={120} height={32} rx={8} /><text className="fig-small fig-bold" x={x + 60} y={y + 21}>{text}</text></g>;
  return <Figure height={142} width={350} label="Si es gato, entonces es animal. Si no es animal, entonces no es gato. Al revés no se puede concluir."
    caption="La flecha avanza de gato a animal. Si niegas el final, regresas negando: no es animal, entonces no es gato. Que sea animal no prueba que sea gato.">
    <defs><ArrowHead id={id} /></defs>
    {box(4, 22, "Es gato", "fig-a")}{box(226, 22, "Es animal", "fig-a")}{box(4, 92, "No es gato", "fig-b")}{box(226, 92, "No es animal", "fig-b")}
    <line className="fig-strong" x1={128} x2={220} y1={38} y2={38} markerEnd={`url(#${id})`} /><line className="fig-strong" x1={222} x2={130} y1={108} y2={108} markerEnd={`url(#${id})`} />
    <text className="fig-small" x={175} y={30}>entonces</text><text className="fig-small" x={175} y={127}>entonces</text>
  </Figure>;
}

function Groups() {
  return <Figure height={142} width={350} label="Tres dibujos: todos los A dentro de B, algunos A dentro de B y ningún A dentro de B."
    caption="«Todos los A son B» no dice que todos los B sean A: fuera de A todavía hay B.">
    <circle className="fig-b" cx={50} cy={52} r={44} /><circle className="fig-a" cx={42} cy={60} r={21} />
    <circle className="fig-b" cx={184} cy={52} r={31} /><circle className="fig-a" cx={148} cy={52} r={29} />
    <circle className="fig-b" cx={318} cy={52} r={26} /><circle className="fig-a" cx={258} cy={52} r={24} />
    <path className="fig-grid" d="M106 8V126M223 8V126" />
    {[[42, 65, "A"], [68, 32, "B"], [137, 57, "A"], [196, 57, "B"], [258, 57, "A"], [318, 57, "B"], [50, 122, "Todos"], [166, 122, "Algunos"], [288, 122, "Ninguno"]].map(([x, y, text]) =>
      <text key={`${x}-${text}`} className="fig-label" x={x} y={y}>{text}</text>)}
  </Figure>;
}

function Venn() {
  const names = ["Solo A y B", "A y B, con o sin C"];
  return <Figure height={160} width={330} label="Dos diagramas de tres conjuntos. En solo A y B se marca un sector. En A y B, con o sin C, se marcan dos."
    caption="La palabra «solo» deja fuera a C. Sin ella, el centro también cuenta.">
    {[0, 1].map(index => <svg key={index} x={index * 175} y={0} width={150} height={132} viewBox="0 0 150 132">
      <defs><clipPath id={`venn-a-${index}`}><circle cx={54} cy={48} r={40} /></clipPath><clipPath id={`venn-b-${index}`}><circle cx={96} cy={48} r={40} /></clipPath>
        <mask id={`venn-c-${index}`}><rect width={150} height={132} fill="#fff" />{index === 0 && <circle cx={75} cy={84} r={40} fill="#000" />}</mask></defs>
      <g clipPath={`url(#venn-a-${index})`}><g clipPath={`url(#venn-b-${index})`}><rect className="fig-mark" width={150} height={132} mask={`url(#venn-c-${index})`} /></g></g>
      {[[54, 48], [96, 48], [75, 84]].map(([x, y]) => <circle key={x} className="fig-strong fig-none" cx={x} cy={y} r={40} />)}
      <text className="fig-label" x={32} y={42}>A</text><text className="fig-label" x={118} y={42}>B</text><text className="fig-label" x={75} y={112}>C</text>
    </svg>)}
    {names.map((name, index) => <text key={name} className="fig-small fig-bold" x={75 + index * 175} y={152}>{name}</text>)}
  </Figure>;
}

function Jumps({ rows, caption, label }: { rows: { values: number[]; jumps: string[]; tone: string; offset?: number; gap?: number }[]; caption: string; label: string }) {
  return <Figure height={rows.length * 74} width={340} label={label} caption={caption}>
    {rows.map(({ values, jumps, tone, offset = 0, gap = 98 }, row) => <g key={row} transform={`translate(0 ${row * 74})`}>
      {values.map((value, index) => <g key={index}>
        {index > 0 && <><path className="fig-second" d={`M${22 + offset + (index - 1) * gap} 34Q${22 + offset + (index - .5) * gap} 10 ${22 + offset + index * gap} 34`} />
          <text className="fig-small fig-bold" x={22 + offset + (index - .5) * gap} y={15}>{jumps[index - 1]}</text></>}
        <rect className={tone} x={4 + offset + index * gap} y={36} width={36} height={28} rx={6} /><text className="fig-label" x={22 + offset + index * gap} y={55}>{value}</text>
      </g>)}
    </g>)}
  </Figure>;
}

function Interleaved() {
  const values = [3, 20, 5, 18, 7, 16, 9];
  return <Figure height={126} width={340} label="Secuencia 3, 20, 5, 18, 7, 16, 9. Los lugares impares suman 2 y los lugares pares restan 2."
    caption="Salta de dos en dos lugares: arriba suma 2 y abajo resta 2. Son dos secuencias en una.">
    {values.map((value, index) => <g key={index}>
      {index > 1 && (index % 2 === 0
        ? <><path className="fig-second" d={`M${26 + (index - 2) * 48} 48Q${26 + (index - 1) * 48} 14 ${26 + index * 48} 48`} /><text className="fig-small fig-bold" x={26 + (index - 1) * 48} y={22}>+2</text></>
        : <><path className="fig-second fig-tone-b" d={`M${26 + (index - 2) * 48} 80Q${26 + (index - 1) * 48} 114 ${26 + index * 48} 80`} /><text className="fig-small fig-bold" x={26 + (index - 1) * 48} y={114}>−2</text></>)}
      <rect className={index % 2 ? "fig-b" : "fig-a"} x={8 + index * 48} y={50} width={36} height={28} rx={6} /><text className="fig-label" x={26 + index * 48} y={69}>{value}</text>
    </g>)}
  </Figure>;
}

function Between() {
  const row = (y: number, letters: string[], marked: number, text: string) => <g>
    {letters.map((letter, index) => <g key={letter}><rect className={index === marked ? "fig-b" : "fig-empty"} x={4 + index * 40} y={y} width={34} height={34} rx={6} /><text className="fig-label" x={21 + index * 40} y={y + 23}>{letter}</text></g>)}
    <text className="fig-small fig-start" x={214} y={y + 22}>{text}</text>
  </g>;
  return <Figure height={88} width={350} label="Dos filas de cinco lugares. En la primera, R está entre T y L, pero no en el centro. En la segunda, R está en el centro."
    caption="«Entre» solo pide un vecino a cada lado, cerca o lejos. «En el centro» pide la misma cantidad de lugares a cada lado.">
    {row(4, ["T", "R", "N", "S", "L"], 1, "R entre T y L")}{row(48, ["T", "N", "R", "S", "L"], 2, "R en el centro")}
  </Figure>;
}

function Syllables() {
  const rows = [["Aguda", ["re", "LOJ"], "última"], ["Grave", ["MÓ", "vil"], "penúltima"], ["Esdrújula", ["PÁ", "ja", "ro"], "antepenúltima"]] as const;
  return <Figure height={132} width={350} label="Reloj es aguda: la fuerza va en la última sílaba. Móvil es grave: en la penúltima. Pájaro es esdrújula: en la antepenúltima."
    caption="Cuenta desde el final. La sílaba marcada es la que suena más fuerte, tenga o no tilde.">
    {rows.map(([name, parts, place], row) => <g key={name} transform={`translate(0 ${row * 44})`}>
      <text className="fig-small fig-bold fig-start" x={4} y={25}>{name}</text>
      {parts.map((part, index) => { const x = 240 - (parts.length - index) * 50; const strong = part === part.toUpperCase();
        return <g key={part}><rect className={strong ? "fig-b" : "fig-empty"} x={x} y={4} width={46} height={32} rx={6} /><text className="fig-label" x={x + 23} y={26}>{part}</text></g>; })}
      <text className="fig-small fig-start" x={250} y={25}>{place}</text>
    </g>)}
  </Figure>;
}

function Timeline() {
  const id = useId();
  return <Figure height={244} width={350} label="Línea del tiempo. Una rutina se repite. Una acción terminada es un punto en el pasado. Una acción en curso ocupa un tramo alrededor de ahora. Una acción futura es un punto después de ahora."
    caption="Rutina: se repite. Terminada: un punto antes de ahora. En curso: todavía pasa ahora. Futura: un punto después de ahora.">
    <defs><ArrowHead id={id} /></defs>
    <line className="fig-grid" x1={230} x2={230} y1={20} y2={232} /><text className="fig-small fig-bold" x={230} y={14}>ahora</text>
    {["She walks to school.", "She walked yesterday.", "She is walking now.", "She will walk tomorrow."].map((text, row) => <g key={text} transform={`translate(0 ${56 + row * 54})`}>
      <text className="fig-small fig-start" x={8} y={-14} lang="en">{text}</text>
      <line className="fig-axis" x1={8} x2={338} y1={6} y2={6} markerEnd={`url(#${id})`} />
      {row === 0 && [50, 95, 140, 185, 230, 275, 320].map(x => <circle key={x} className="fig-dot" cx={x} cy={6} r={5} />)}
      {row === 1 && <circle className="fig-dot" cx={150} cy={6} r={7} />}
      {row === 3 && <circle className="fig-dot" cx={300} cy={6} r={7} />}
      {row === 2 && <rect className="fig-dot" x={195} y={0} width={70} height={12} rx={6} />}
    </g>)}
  </Figure>;
}

const diagrams: Record<string, () => ReactNode> = {
  "hc-orden/extremos": () => <Between />,
  "hc-secuencias/operacion": () => <Jumps label="Una secuencia que suma 4: 3, 7, 11, 15. Otra que multiplica por 2: 3, 6, 12, 24."
    caption="Mira los saltos. Si son iguales, suma lo mismo. Si crecen cada vez, prueba multiplicar."
    rows={[{ values: [3, 7, 11, 15], jumps: ["+4", "+4", "+4"], tone: "fig-a" }, { values: [3, 6, 12, 24], jumps: ["×2", "×2", "×2"], tone: "fig-b" }]} />,
  "hc-secuencias/alternancia": () => <Interleaved />,
  "hc-diagramas/exacto": () => <Venn />,
  "hc-condicional/flecha": () => <Conditional />,
  "hc-condicional/grupos": () => <Groups />,
  "es-ortografia/silaba-tonica": () => <Syllables />,
  "en-verb-forms/tiempos-y-aspecto": () => <Timeline />,
  "mat-enteros/recta-y-distancia": () => <Distance />,
  "mat-fracciones/denominador-comun": () => <FractionBars />,
  "mat-ecuaciones/igualdad-o-limite": () => <LimitLine />,
  "mat-ecuaciones/invertir-o-conservar": () => <FlipInequality />,
  "mat-polinomios/suma-y-producto": () => <AreaModel />,
  "mat-cuadraticas/factor-o-discriminante": () => <Roots />,
  "mat-funciones/punto-medio-y-distancia": () => <Midpoint />,
  "mat-funciones/pendiente-y-valor": () => <Slope />,
  "mat-funciones/una-o-varias-salidas": () => <VerticalTest />,
  "mat-sistemas/paralelas-o-coincidentes": () => <LinePairs />,
  "mat-angulos/igualdad-o-suplemento": () => <Parallels />,
  "mat-angulos/interior-y-exterior": () => <ExteriorAngle />,
  "mat-triangulos/sumar-o-restar-cuadrados": () => <Pythagoras />,
  "mat-areas/borde-y-superficie": () => <PerimeterArea />,
  "mat-areas/arco-y-sector": () => <Sector />,
  "mat-solidos/bases-y-vertice": () => <Solids />,
  "mat-solidos/base-por-altura": () => <ThirdOfVolume />,
  "mat-estadistica/media-mediana-y-moda": () => <DotPlot />,
  "mat-probabilidad/con-y-sin-reemplazo": () => <Urn />,
};

export const diagramKeys = Object.keys(diagrams);

export function RuleDiagram({ lesson, section }: { lesson: string; section: string }) {
  return diagrams[`${lesson}/${section}`]?.() ?? null;
}
