// الصور المولّدة اتشالت للأبد. الدالة دي بترجّع محجوب ومفيش أي طلب شبكة.
export async function isAiEnabled() { return false; }
export async function generateAiImage() { return { ok: false, blocked: true, message: 'الصور المولّدة مش متاحة.' }; }
