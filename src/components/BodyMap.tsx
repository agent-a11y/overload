import { groupName, stepOf, type MuscleGroup } from '../engine/ranks';
import { METAL } from './RankPlate';

/** One side of the body, in a 200 x 380 box with the spine at x = 100. The other side is its mirror. */
const OUTLINE = 'M100 40L109 41C109 47 111 51 115 53C126 57 140 57 149 65C157 73 158 86 158 97C161 110 160 122 159 131C165 146 167 162 165 179C169 187 168 198 162 203C155 204 152 194 152 184C146 169 140 151 138 135C135 124 134 114 133 106C132 122 131 140 134 156C141 173 144 198 140 226C138 245 133 257 133 270C139 287 137 314 130 345C131 355 138 364 135 371L114 372C111 361 113 350 113 344C107 322 106 292 110 271C105 250 101 224 100 204Z';
type Shape = [group: MuscleGroup, d: string];
const FOREARM = 'M142 133C147 136 153 136 156 132C162 146 163 161 162 177L154 180C148 165 142 149 142 133Z';
const FRONT: Shape[] = [
  ['back', 'M108 49C111 54 118 57 127 60L108 62C104 59 105 53 108 49Z'],
  ['shoulders', 'M132 62C145 62 153 74 154 91C146 92 139 88 135 80C131 73 129 66 132 62Z'],
  ['chest', 'M102 66C112 62 123 63 129 67C134 77 136 87 131 95C123 104 109 104 102 98Z'],
  ['biceps', 'M137 91C143 94 149 95 154 95C158 107 157 120 153 131C147 132 143 129 141 122C137 112 135 101 137 91Z'],
  ['forearms', FOREARM],
  ['abs', 'M102 105C107 106 112 106 116 105L116 119L102 119Z'], ['abs', 'M102 122L116 122L116 136L102 136Z'], ['abs', 'M102 139L116 139L116 154L102 154Z'],
  ['abs', 'M102 157L116 157C115 173 109 187 102 194Z'],
  ['abs', 'M119 104C125 102 129 100 131 98C130 116 128 136 131 154C126 159 121 164 119 170Z'],
  ['quads', 'M118 176C124 170 129 165 132 161C140 180 142 206 137 232C134 248 129 259 122 262C112 250 107 222 106 192C110 188 114 182 118 176Z'],
  ['quads', 'M102 200L104 197C105 219 108 238 113 254C107 249 102 226 102 200Z'],
  ['calves', 'M113 275C119 270 128 271 131 278C137 296 134 320 127 343L118 343C111 320 109 294 113 275Z'],
];
const BACK: Shape[] = [
  ['back', 'M102 45L108 46C110 54 119 58 130 61C120 70 112 84 102 106Z'],
  ['shoulders', 'M133 62C146 62 153 74 154 90C146 91 138 86 134 79C130 73 130 66 133 62Z'],
  ['back', 'M129 70C132 80 135 87 138 92C132 99 121 98 113 91C118 82 123 75 129 70Z'],
  ['back', 'M111 94C121 102 131 102 137 98C137 116 131 134 119 147C110 137 105 123 103 110Z'],
  ['back', 'M102 114C105 128 111 141 117 151L114 163L102 166Z'],
  ['triceps', 'M139 94C145 95 150 94 154 93C158 106 157 120 153 131C147 132 143 128 141 120C138 111 137 102 139 94Z'],
  ['forearms', FOREARM],
  ['glutes', 'M102 169L115 166C126 164 134 172 136 184C136 198 122 207 102 203Z'],
  ['hamstrings', 'M104 208C117 211 129 207 137 198C141 219 136 243 128 262C120 265 114 263 111 258C106 243 104 225 104 208Z'],
  ['calves', 'M112 272C120 267 130 269 133 279C138 296 132 314 124 326C115 317 108 295 112 272Z'],
  ['calves', 'M114 322C117 327 121 331 124 331L128 325L125 345L118 345Z'],
];

function Figure({ shapes, side, ratings, selected, onSelect }: { shapes: Shape[]; side: string; ratings: Map<MuscleGroup, number | null>; selected: MuscleGroup | null; onSelect: (g: MuscleGroup) => void }) {
  const half = (
    <>
      <path d={OUTLINE} fill="#292623" />
      {shapes.map(([group, d], i) => {
        const rating = ratings.get(group);
        return <path key={i} d={d} data-group={group} data-selected={group === selected || undefined} fill={rating == null ? '#3d3933' : METAL[stepOf(rating).tier][1]} onClick={() => onSelect(group)} />;
      })}
    </>
  );
  return (
    <svg viewBox="28 0 144 380" className="body-figure" aria-hidden="true">
      <ellipse cx="100" cy="23" rx="15" ry="19" fill="#292623" />
      <g>{half}</g>
      <g transform="translate(200 0) scale(-1 1)">{half}</g>
      <title>{side}</title>
    </svg>
  );
}

/** Front and back, each muscle in the metal of its tier. Tapping one opens it in the list below. */
export function BodyMap({ ratings, selected, onSelect }: { ratings: Map<MuscleGroup, number | null>; selected: MuscleGroup | null; onSelect: (g: MuscleGroup) => void }) {
  const said = [...ratings].flatMap(([g, r]) => (r == null ? [] : [`${groupName(g)} ${stepOf(r).label}`])).join(', ');
  return (
    <div className="card body-map" role="img" aria-label={said ? `Body map: ${said}` : 'Body map: nothing ranked yet'}>
      <Figure side="Front" shapes={FRONT} {...{ ratings, selected, onSelect }} />
      <Figure side="Back" shapes={BACK} {...{ ratings, selected, onSelect }} />
    </div>
  );
}
