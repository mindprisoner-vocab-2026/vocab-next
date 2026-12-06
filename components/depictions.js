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

export const hasDepictions = (shapeId) => !!DEPICTIONS[shapeId];
export const depTitle = (shapeId) => pick(DEPICTIONS[shapeId]?.title);
export const depName = (it) => pick(it.name);
export const depDesc = (it) => pick(it.desc);
