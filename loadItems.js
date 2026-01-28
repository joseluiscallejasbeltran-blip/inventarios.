const loadItems = async () => {
  // Load item chunks listed in data/items/index.json and then attempt to merge
  // a costs lookup from data/items/costs.json (if present) into each item as .lastCost.
  // If the index isn't present or fails, fall back to the legacy all.json and still
  // try to merge costs afterwards.
  const indexPath = 'data/items/index.json';

  async function fetchCosts() {
    try {
      const r = await fetch('data/items/costs.json');
      if(!r.ok) return null;
      const costs = await r.json();
      // costs is expected to be an object mapping "code" -> numeric cost
      return costs;
    } catch (e) {
      return null;
    }
  }

  try {
    const idxRes = await fetch(indexPath);
    if(!idxRes.ok) throw new Error('index not found');
    const chunks = await idxRes.json();
    if(!Array.isArray(chunks) || chunks.length === 0) throw new Error('no chunks listed');
    // try fetching each chunk but don't fail the whole load when a single chunk is missing;
    // return an empty array for that chunk and continue with the rest.
    const promises = chunks.map(async (rel) => {
      try {
        const p = `data/items/${rel}`;
        const r = await fetch(p);
        if(!r.ok){
          console.warn(`Warning: failed to fetch chunk ${p} (status ${r.status}), skipping.`);
          return [];
        }
        const data = await r.json();
        // Ensure returned value is an array
        return Array.isArray(data) ? data : [];
      } catch (e) {
        console.warn(`Warning: error fetching chunk data/items/${rel}:`, e);
        return [];
      }
    });
    const arrays = await Promise.all(promises);
    // flatten arrays into one items array (skip non-array entries safely)
    const items = arrays.reduce((acc, a) => acc.concat(Array.isArray(a) ? a : []), []);

    // try to load costs and merge into items
    const costs = await fetchCosts();
    if(costs && typeof costs === 'object'){
      for(const it of items){
        if(it && it.code && costs[it.code] !== undefined){
          // attach numeric lastCost
          it.lastCost = Number(costs[it.code]);
        }
      }
    }

    return items;
  } catch (err) {
    // fallback to legacy single-file source
    const legacy = 'data/items/all.json';
    const res = await fetch(legacy);
    if(!res.ok) throw new Error(`Could not fetch ${legacy}`);
    const data = await res.json();

    // try to merge costs into legacy data
    try {
      const rCosts = await fetch('data/items/costs.json');
      if(rCosts && rCosts.ok){
        const costs = await rCosts.json();
        if(costs && typeof costs === 'object'){
          for(const it of data){
            if(it && it.code && costs[it.code] !== undefined){
              it.lastCost = Number(costs[it.code]);
            }
          }
        }
      }
    } catch(e){
      // ignore cost merge errors in fallback
    }

    return data;
  }
};

export default loadItems;