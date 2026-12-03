export const stepsPerBar = 16;
export const phaseNames = ["Прогрев", "Погоня", "Под жёлтым", "Рестарт", "Полный газ", "Выбег"];
export const sectionBars = [8, 16, 8, 16, 16, 8];
export const sectionStarts = sectionBars.map((_, i) => sectionBars.slice(0,i).reduce((a,b)=>a+b,0)*16);
export const lapSteps = sectionBars.reduce((a,b)=>a+b,0)*16;
export const voiceNames = ["Ударные","Бас","Лид","Аккорды"];
export const lapStep = step => ((step % lapSteps) + lapSteps) % lapSteps;
export const phaseAt = step => sectionStarts.filter(start => start <= lapStep(step)).length-1;
const rhythms = [
 ["1000000010000010","1000000000100000","0000000000010000","1000000000000000"],
 ["1010101010101010","1001001010010010","0010010000100100","1000000010000000"],
 ["0000001000000010","1000000000000000","1000000100000000","1000000000000000"],
 ["1010101010101011","1001001010100100","0010010100100101","1000001000001000"],
 ["1011101010111011","1010011010100110","1010010110100101","1000001010000010"],
 ["1000000010000010","1000000000000000","0000000100000000","1000000000000000"]
];
export const initialPatterns = rhythms.map(rows => rows.map(row=>Array.from(row, value=>value==="1")));
export const throttlePositions=[0,.09,.19,.31,.38,.45,.56,.64,.76,.87,.94,1];
export const initialThrottle=[.18,.45,.65,.82,.16,.28,.7,.84,1,.97,.35,.18];
export function throttleAt(progress, values) {
  const end=throttlePositions.findIndex(x=>x>=progress);
  if(end<1) return end===0?values[0]:values.at(-1);
  const start=end-1, t=(progress-throttlePositions[start])/(throttlePositions[end]-throttlePositions[start]);
  return values[start]+(values[end]-values[start])*t*t*(3-2*t);
}

// Each progression uses MIDI bass roots; upper voices spell the same chords.
const roots=[[40,40,36,38],[40,36,43,38],[36,33,36,35],[40,38,36,35],[40,43,36,38],[36,38,40,40]];
const contours=[[0,2,1,0],[0,1,2,1],[2,1,0,1],[1,0,2,3],[0,2,3,1],[2,1,0,0]];
export function arrangement(absoluteStep, patterns) {
  const position=lapStep(absoluteStep), phase=phaseAt(position);
  const relative=position-sectionStarts[phase], bar=Math.floor(relative/16), step=relative%16;
  const length=sectionBars[phase], fraction=(bar+step/16)/length;
  const lastBar=bar===length-1, fill=bar%4===3 && step>=13;
  const voices=patterns[phase].map(pattern=>pattern[step]);
  const root=roots[phase][Math.floor(bar/2)%4];
  const third=[40,33,35].includes(root)?3:4;
  const intervals=[0,third,7,12];
  const motif=contours[phase][(Math.floor(step/3)+(bar%4===3?1:0))%4];
  const accent=[.32+.36*fraction,.73+.14*fraction,.49,.58+.35*fraction,.97,.75-.48*fraction][phase];
  const breath=lastBar && step>=14 && (phase===1 || phase===3 || phase===4);
  return {
    phase, bar, step, accent, braking:phase===2,
    percussion:!breath && (voices[0] || (fill && [1,3,4].includes(phase) && patterns[phase][0].some(Boolean))) && (phase!==5 || bar<5),
    bass:voices[1] && !breath && (phase!==0 || bar>=2) && (phase!==5 || bar<6),
    lead:voices[2] && !breath && (phase!==0 || bar>=4) && (phase!==5 || bar<5),
    chord:voices[3] && (phase!==5 || bar<7),
    bassNote:root+(step===14?12:0),
    leadNote:root+24+intervals[motif]+(phase===4 && bar>=8?12:0),
    chordNotes:[root+12,root+12+third,root+19,root+23-(third===4?0:1)],
    chordLength:phase===2 || phase===5?13:phase===4?5:8
  };
}
