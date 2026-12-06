// تصورات بديلة لكل عنصر في عالم الذرات: عنصر ← ليستة تصورات ← محاكاة حقيقية.
// كل تصور بيقول اسم ملف المحاكاة بتاعه، والملف بيتحمّل وقت الفتح بس (مفيش تحميل مسبق).
import { uiLang } from '../js/i18n.js';

const T = (ar, en) => ({ ar, en });
const pick = (o) => { const l = uiLang(); return (o && (o[l] || (l !== 'ar' ? o.en : ''))) || o?.ar || ''; };

export const DEPICTIONS = {
  galaxy: {
    title: T('تصورات المجرة', 'Galaxy depictions'),
    sim: () => import('./sims/galaxy.js'),
    items: [
      { id: 'spiral', name: T('حلزونية', 'Spiral'), desc: T('نواة مضيئة وأذرع بتلف حوالين بعض، وفيها نجوم جديدة كتير.', 'A bright bulge with arms wound around it, full of young stars.'), color: '#6f8cff' },
      { id: 'elliptical', name: T('بيضاوية', 'Elliptical'), desc: T('كتلة نجوم قديمة مفيش فيها أذرع، شكلها كورة مضغوطة.', 'Old stars with no arms, shaped like a squashed ball.'), color: '#f0b357' },
      { id: 'irregular', name: T('غير منتظمة', 'Irregular'), desc: T('مفيش شكل ثابت: تجمعات نجوم وغبار متفرقة، غالبًا بفعل جاذبية مجرة قريبة.', 'No fixed shape: loose clumps of stars and dust, often pulled by a nearby galaxy.'), color: '#ff8ab0' },
    ],
  },
  atom: {
    title: T('تصورات الذرة', 'Atom depictions'),
    sim: () => import('./sims/atom.js'),
    items: [
      { id: 'dalton', name: T('نموذج دالتون', "Dalton's model"), desc: T('الذرة كورة مصمتة صغيرة، مش قابلة للتقسيم.', 'A tiny solid ball that cannot be divided.'), color: '#9aa7c7' },
      { id: 'thomson', name: T('نموذج طومسون', "Thomson's model"), desc: T('كريه موجبة شايلة إلكترونات صغيرة جوّاها.', 'A positive sphere with small electrons stuck inside it.'), color: '#7fd1ff' },
      { id: 'rutherford', name: T('نموذج رذرفورد', "Rutherford's model"), desc: T('نواة صغيرة في النص ومساحة فاضية حواليها؛ جسيمات ألفا بتتردد حوالينها.', 'A tiny nucleus with mostly empty space; alpha particles bounce around it.'), color: '#ffd166' },
      { id: 'bohr', name: T('نموذج بور', "Bohr's model"), desc: T('إلكترونات في مدارات محددة حوالين النواة.', 'Electrons on fixed orbits around the nucleus.'), color: '#8ce99a' },
      { id: 'quantum', name: T('السحابة الكمية', 'Quantum cloud'), desc: T('مكان الإلكترون احتمالي: سحابة كثافة حوالين النواة.', 'The electron has no fixed path: a cloud of probability around the nucleus.'), color: '#c9a7ff' },
    ],
  },
  cluster: {
    title: T('تصورات كلاسيك', 'Classic depictions'),
    sim: () => import('./sims/cluster.js'),
    items: [
      { id: 'cluster', name: T('عناقيد', 'Clusters'), desc: T('الكلمات القريبة من بعضها بتتلم في مجموعات، وكل مجموعة بتلف حوالين نفسها.', 'Nearby words gather into clumps, each turning around itself.'), color: '#7fb2ff' },
      { id: 'ring', name: T('حلقة', 'Ring'), desc: T('كل الكلمات على دايرة واحدة، مفيش مجموعة مسيطرة.', 'All words on one circle, with no dominant group.'), color: '#ffd166' },
      { id: 'mesh', name: T('شبكة', 'Mesh'), desc: T('الكلمات على شبكة منتظمة، والخيوط بينها بتوضح الترتيب.', 'Words on a regular grid, with links showing the order.'), color: '#8ce99a' },
    ],
  },
  ocean: {
    title: T('تصورات أعماق البحر', 'Deep-sea depictions'),
    sim: () => import('./sims/ocean.js'),
    items: [
      { id: 'waves', name: T('أمواج', 'Waves'), desc: T('موج على السطح بيرتفع وينزل، والعمق تحته ساكن.', 'Surface waves rising and falling over a still deep.'), color: '#5fd0ff' },
      { id: 'current', name: T('تيار', 'Current'), desc: T('تيار ماء بيمشي في اتجاه واحد وشايل معاه حبيبات.', 'A current flowing one way, carrying particles along.'), color: '#7fffd4' },
      { id: 'tide', name: T('مد وجزر', 'Tide'), desc: T('القمر بيشد مية البحر، فينتفخ ناحية القمر ويقل في الناحية التانية.', 'The Moon pulls the water: a bulge toward it and a low on the far side.'), color: '#c9a7ff' },
    ],
  },
  neural: {
    title: T('تصورات الخلية العصبية', 'Neuron depictions'),
    sim: () => import('./sims/neuron.js'),
    items: [
      { id: 'parts', name: T('أجزاء الخلية', 'Parts of the neuron'), desc: T('جسم الخلية والتشعبات والمحور ونهاياته.', 'The cell body, dendrites, axon and its terminals.'), color: '#8ce99a' },
      { id: 'signal', name: T('السيال الكهربي', 'Action potential'), desc: T('نبضة بتتحرك على المحور من جسم الخلية للنهايات.', 'A pulse travelling along the axon from the body to the terminals.'), color: '#ffd166' },
      { id: 'synapse', name: T('المشبك', 'Synapse'), desc: T('حويصلات بتطلع نواقل كيميائية تعبر الفتحة للخلية اللي بعدها.', 'Vesicles release chemicals across the gap to the next cell.'), color: '#7fd1ff' },
    ],
  },
};

// التصور الافتراضي لكل شكل: هو نفس شكل العالم اللي كان موجود قبل الدمج، فاللي مش بيختار حاجة بيشوف نفس اللي شافه دايماً.
export const DEP_DEFAULT = { cluster: 'cluster', galaxy: 'spiral', atom: 'bohr', ocean: 'waves', neural: 'parts' };

export const hasDepictions = (shapeId) => !!DEPICTIONS[shapeId];
export const depItems = (shapeId) => DEPICTIONS[shapeId]?.items || [];
export const depDefault = (shapeId) => DEP_DEFAULT[shapeId] || depItems(shapeId)[0]?.id || '';
export const hasDep = (shapeId, id) => depItems(shapeId).some((it) => it.id === id);
export const depTitle = (shapeId) => pick(DEPICTIONS[shapeId]?.title);
export const depName = (it) => pick(it.name);
export const depDesc = (it) => pick(it.desc);
