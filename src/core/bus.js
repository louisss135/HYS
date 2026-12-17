// Tiny event bus used for cross-system reactions (noise, crashes, events...)
const subs = new Map();
export const Bus = {
  on(name, fn) {
    if (!subs.has(name)) subs.set(name, []);
    subs.get(name).push(fn);
    return () => subs.set(name, subs.get(name).filter((f) => f !== fn));
  },
  emit(name, data) {
    const l = subs.get(name);
    if (l) for (const f of l.slice()) f(data);
  },
};
