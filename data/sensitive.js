// كلمات حساسة (جنسية / بذيئة / عنف شديد): الكلمة ومعناها بيظهروا بس، من غير أي صورة ومن غير جمل أمثلة فيها كلمات من دي.
// القايمة مقصودة تبقى واسعة: الأحسن نمنع صورة زيادة على إننا نعرض حاجة مش لايقة.
const WORDS = ['sex', 'sexy', 'sexual', 'sexually', 'sexuality', 'erotic', 'erotica', 'porn', 'porno', 'pornography', 'pornographic', 'nude', 'nudity', 'naked', 'nsfw', 'topless', 'lingerie', 'underwear', 'panties', 'bra', 'thong', 'bikini', 'strip', 'stripper', 'striptease', 'fetish', 'bdsm', 'bondage', 'orgasm', 'orgy', 'masturbate', 'masturbation', 'penis', 'vagina', 'vulva', 'anus', 'anal', 'genitals', 'genital', 'testicles', 'scrotum', 'breast', 'breasts', 'boob', 'boobs', 'nipple', 'nipples', 'butt', 'ass', 'asshole', 'dick', 'cock', 'pussy', 'cunt', 'twat', 'slut', 'whore', 'prostitute', 'prostitution', 'escort', 'hooker', 'pimp', 'brothel', 'incest', 'rape', 'rapist', 'molest', 'molestation', 'pedophile', 'paedophile', 'pedophilia', 'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'bastard', 'damn', 'bollocks', 'wank', 'wanker', 'jerk', 'blowjob', 'handjob', 'cum', 'semen', 'sperm', 'ejaculate', 'ejaculation', 'erection', 'horny', 'seduce', 'seductive', 'seduction', 'intercourse', 'copulate', 'copulation', 'fornicate', 'fornication', 'adultery', 'orgasmic', 'dildo', 'condom', 'voyeur', 'gangbang', 'hentai', 'milf', 'cleavage', 'boudoir', 'gore', 'gory', 'decapitate', 'decapitation', 'beheading', 'mutilate', 'mutilation', 'dismember', 'torture', 'massacre', 'genocide', 'corpse', 'cadaver', 'suicide', 'nigger', 'nigga', 'faggot', 'retard', 'tranny', 'kike', 'spic', 'chink'];
const SET = new Set(WORDS);
const AR = /(جنس|جنسي|عاري|عارية|عري|إباح|اباح|سكس|بورن|شرج|قضيب|مهبل|ثدي|نهد|اغتصاب|إغتصاب|دعارة|عاهرة|شرموطة|كس|زب|طيز|منيك|متناك|قحبة|شاذ)/;
const tokens = (s) => String(s || '').toLowerCase().replace(/[^a-z\u0600-\u06ff\s'-]/g, ' ').split(/\s+/).filter(Boolean);
const stem = (w) => w.replace(/(ing|ed|es|s)$/, '');
export function hasSensitive(text) {
  const s = String(text || ''); if (AR.test(s)) return true;
  return tokens(s).some((t) => SET.has(t) || SET.has(stem(t)) || SET.has(t.replace(/-/g, '')));
}
export const isSensitiveTerm = (term) => hasSensitive(term);
