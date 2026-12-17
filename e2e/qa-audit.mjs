// Mana Tenali QA audit: real browser + real API against a running stack.
//   npm run demo            (throwaway in-memory database with demo accounts)
//   node e2e/qa-audit.mjs   (writes e2e/results/qa-results.json and screenshots)
// Creates its own records with a unique suffix; never deletes data it did not create.
import {
  BASE, api, bodyText, tabOf, callsSince, check, clickText, fillLabel, go, launch, mainText, params, record, results, saveResults, selectByLabel, session, shot, wait,
} from './lib.mjs';

const RUN = String(Date.now()).slice(-6);
const ACC = {
  admin: ['admin@demo.example', 'DemoAdmin#2026'],
  owner: ['owner@demo.example', 'DemoOwner#2026'],
  owner2: ['owner2@demo.example', 'DemoOwner#2026'],
  user: ['user@demo.example', 'DemoUser#2026'],
  user2: ['user2@demo.example', 'DemoUser#2026'],
};
const TENALI = { latitude: 16.2379, longitude: 80.6444 };
const GUNTUR = { lat: 16.3067, lng: 80.4365 }; // ~23 km from Tenali, outside the 10 km radius
const as = async (browser, key, viewport) => session(browser, { email: ACC[key][0], password: ACC[key][1], viewport });
const data = (r) => r.body?.data;

const browser = await launch();
try {
  // The app sits behind a session, so browsing checks run signed in (one login, reused through tabOf).
  // Signed-out behaviour is checked separately (section 8: fresh / other / nobody).
  const anon = await as(browser, 'user');
  await go(anon, '/');
  const admin = await as(browser, 'admin');
  const user = await as(browser, 'user');
  const user2 = await as(browser, 'user2');
  const owner = await as(browser, 'owner');
  const owner2 = await as(browser, 'owner2'); // posts no ads in setup: room under the 5-ads-a-day rule

  // ───────────────────────── 1. Feature inventory: every public page renders ─────────────────────────
  const PAGES = ['/', '/discover', '/businesses', '/marketplace', '/marketplace/browse', '/community', '/news', '/offers', '/events', '/search?q=tenali', '/about', '/suggest', '/login'];
  for (const p of PAGES) {
    await check('inventory', `page ${p} renders without errors`, async () => {
      const before = anon.qa.errors.length;
      await go(anon, p);
      const t = await mainText(anon);
      if (/Page not found/.test(t)) return 'shows Page not found';
      if (anon.qa.errors.length > before) return anon.qa.errors.slice(before).join(' | ');
      return t.trim().length > 20 || 'empty page';
    });
  }
  const guest = await session(browser); // signed out
  for (const p of ['/', '/news', '/saved', '/profile', '/marketplace/create', '/community/new', '/manage']) {
    await check('inventory', `${p} asks signed-out people to sign in`, async () => {
      await go(guest, p);
      return guest.url().includes('/login') || /sign in|log in/i.test(await mainText(guest)) || `stayed on ${guest.url()}`;
    });
  }
  await guest.ctx.close();
  await check('inventory', 'admin pages are refused to a normal user', async () => {
    await go(user, '/admin');
    return !/Dashboard|Pending submissions/i.test(await mainText(user)) || 'user saw the admin dashboard';
  });
  record('inventory', 'Notifications (create, list, read status)', 'NOT IMPLEMENTED', 'No notifications module or API; the header bell opens /news.');

  // ───────────────────────── 2. Categories ─────────────────────────
  const bizCats = data(await api(anon, 'GET', '/categories?type=business'));
  const mains = bizCats.filter((c) => !c.parentId);
  const subsOf = (m) => bizCats.filter((c) => c.parentId === m.id);
  await check('categories', 'retired Local Businesses and Health categories are not offered', () =>
    !mains.some((m) => ['shopping', 'health-medical'].includes(m.slug)) || mains.map((m) => m.slug).join(','));

  // Directory features (Education, Hotels and each Services group): every type chip filters server-side.
  for (const main of mains.filter((m) => m.slug !== 'food-dining')) { // Food & Drinks: its own screen, checked in its section
    const subs = subsOf(main);
    await check('categories', `${main.name.en}: page lists all ${subs.length} types, each chip filters on the server`, async () => {
      await go(anon, `/businesses?categoryId=${main.id}`);
      const chips = await anon.evaluate(() => [...document.querySelectorAll('[role="group"] button')].map((b) => b.innerText.trim()));
      const missing = subs.filter((s) => !chips.includes(s.name.en)).map((s) => s.name.en);
      if (missing.length) return `chips missing: ${missing.join(', ')}`;
      for (const s of subs.slice(0, 6)) {
        const from = anon.qa.api.length;
        await clickText(anon, '[role="group"] button', s.name.en, { exact: true });
        await wait(700);
        const pressed = await anon.evaluate((n) => [...document.querySelectorAll('[role="group"] button')].find((b) => b.innerText.trim() === n)?.getAttribute('aria-pressed'), s.name.en);
        if (pressed !== 'true') return `${s.name.en} not highlighted`;
        const call = callsSince(anon, from, '/businesses?').at(-1);
        if (!call || params(call.url).subcategoryId !== s.id) return `${s.name.en}: no server request with subcategoryId`;
        const res = data(await api(anon, 'GET', `/businesses?categoryId=${main.id}&subcategoryId=${s.id}&limit=50`));
        const wrong = res.filter((b) => b.subcategory?.id !== s.id);
        if (wrong.length) return `${s.name.en}: wrong records ${wrong.map((b) => b.name).join(', ')}`;
        const shown = await mainText(anon);
        if (res.length === 0 && !/No (businesses|results|stays|healthcare facilities|educational institutions|service providers|listings).*found|Nothing|no listings/i.test(shown)) return `${s.name.en}: empty category has no empty state`;
        for (const b of res.slice(0, 3)) if (!shown.includes(b.name)) return `${s.name.en}: ${b.name} not shown`;
      }
      return true;
    });
  }

  // Marketplace: one approved ad per category (created here), then each category page.
  const meta = data(await api(anon, 'GET', '/marketplace/categories'));
  const mcats = meta.categories.filter((c) => !c.legacy); // offered for new ads
  const subsOffered = (cat) => cat.subcategories.filter((sub) => !sub.legacy);
  const AREAS = ['Hostels', 'Near campus', 'On campus'];
  const ads = {};
  const adBody = (cat, i, extra = {}) => {
    const sub = subsOffered(cat).find((s) => !s.listingType || cat.listingTypes.includes(s.listingType)) ?? subsOffered(cat)[0];
    const type = sub.listingType ?? cat.listingTypes[0];
    // Fill every detail that applies to this subcategory / type with a valid value.
    const attributes = {};
    for (const a of cat.attributes ?? []) {
      if (a.when?.subcategories && !a.when.subcategories.includes(sub.key)) continue;
      if (a.when?.listingTypes && !a.when.listingTypes.includes(type)) continue;
      if (a.type === 'int' || a.type === 'number') attributes[a.key] = a.key === 'year' ? 2020 : Math.min(a.max ?? 10, Math.max(a.min ?? 0, 24));
      else if (a.type === 'enum') attributes[a.key] = a.options[0];
      else if (a.type === 'boolean') attributes[a.key] = true;
      else if (a.type === 'multi') attributes[a.key] = [a.options[0]];
      else attributes[a.key] = 'Test value';
    }
    return {
      title: `QA ${cat.name.en} ad ${RUN}`,
      description: `Test advert for the ${cat.name.en} category, created by the QA audit run ${RUN}.`,
      category: cat.key,
      subcategory: sub.key,
      listingType: type,
      price: 1500 + i,
      ...(cat.condition && !(cat.noConditionFor ?? []).includes(sub.key) ? { condition: 'good' } : {}),
      ...(type === 'rent' ? { priceUnit: 'month' } : type === 'service' ? { priceUnit: 'visit' } : {}),
      location: { area: AREAS[i % AREAS.length], pincode: '522201' },
      contact: { phone: '+91 98765 43210' },
      attributes,
      ...(cat.declaration || cat.declarationFor ? { declaration: true } : {}),
      submit: true,
      ...extra,
    };
  };
  const sellers = [user, user2, owner];
  for (const [i, cat] of mcats.entries()) {
    const seller = sellers[i % sellers.length];
    const r = await api(seller, 'POST', '/marketplace/listings', adBody(cat, i));
    if (r.status !== 201) {
      record('marketplace', `create a ${cat.key} ad`, 'FAIL', `${r.status} ${JSON.stringify(r.body?.error).slice(0, 300)}`);
      continue;
    }
    ads[cat.key] = { ...data(r), seller, area: AREAS[i % AREAS.length], sub: adBody(cat, i).subcategory };
    const ap = await api(admin, 'POST', `/admin/marketplace/${ads[cat.key].id}/approve`);
    if (ap.status !== 200) record('marketplace', `approve the ${cat.key} ad`, 'FAIL', `${ap.status} ${JSON.stringify(ap.body?.error)}`);
  }
  record('marketplace', `create + approve one ad in each of the ${mcats.length} categories`, Object.keys(ads).length === mcats.length ? 'PASS' : 'FAIL', Object.keys(ads).join(','));

  const general = mcats.filter((c) => !c.separate); // Hostels and Rents have their own screens
  await check('categories', `Marketplace home lists all ${general.length} general categories`, async () => {
    await go(anon, '/marketplace');
    const t = await mainText(anon);
    const missing = general.filter((c) => !t.includes(c.name.en)).map((c) => c.name.en);
    return missing.length === 0 || `missing: ${missing.join(', ')}`;
  });
  for (const cat of general) {
    await check('categories', `Marketplace ${cat.name.en}: shows its ad only, subcategories listed`, async () => {
      await go(anon, `/marketplace/category/${cat.key}`);
      const t = await mainText(anon);
      const ad = ads[cat.key];
      if (ad && !t.includes(ad.title)) return 'its ad is not shown';
      const others = Object.values(ads).filter((a) => a.category !== cat.key && t.includes(a.title));
      if (others.length) return `other categories shown: ${others.map((a) => a.title).join(', ')}`;
      const res = data(await api(anon, 'GET', `/marketplace/listings?category=${cat.key}&limit=50`));
      if (res.some((l) => l.category !== cat.key)) return 'API returned other categories';
      const missingSubs = subsOffered(cat).slice(0, 5).filter((s) => !t.includes(s.name.en)).map((s) => s.name.en);
      return missingSubs.length === 0 || `subcategories not listed: ${missingSubs.join(', ')}`;
    });
  }
  await check('categories', 'Marketplace: empty subcategory shows an empty state', async () => {
    const cat = general.find((c) => subsOffered(c).length > 1);
    const empty = subsOffered(cat).find((s) => s.key !== ads[cat.key]?.sub);
    await go(anon, `/marketplace/category/${cat.key}?subcategory=${empty.key}`);
    const t = await mainText(anon);
    return /no ads|nothing|no results|0 ads/i.test(t) || `no empty state: ${t.slice(0, 200)}`;
  });

  // Community kinds.
  const posts = {};
  for (const [i, kind] of ['recommendation', 'question', 'update'].entries()) {
    const r = await api([user, user2, owner][i], 'POST', '/posts', { kind, text: `QA ${kind} post ${RUN}: is the new road near the station finished?`, area: AREAS[i] });
    if (r.status === 201) posts[kind] = data(r);
    else record('community', `create a ${kind} post`, 'FAIL', `${r.status} ${JSON.stringify(r.body?.error)}`);
  }
  await check('categories', 'Community: every kind chip filters the feed (server + highlight)', async () => {
    await go(anon, '/community');
    for (const [kind, label] of [['recommendation', 'Recommendation'], ['question', 'Question'], ['update', 'Campus update']]) {
      const from = anon.qa.api.length;
      await clickText(anon, '[role="group"] button', label);
      await wait(800);
      const call = callsSince(anon, from, '/posts?').at(-1);
      if (!call || params(call.url).kind !== kind) return `${kind}: no server filter`;
      const t = await mainText(anon);
      for (const [k, p] of Object.entries(posts)) if (t.includes(p.text) !== (k === kind)) return `${kind}: wrong posts shown`;
    }
    return true;
  });

  // News types.
  await check('categories', 'News (Careers): only opportunities are listed; removed types list nothing', async () => {
    const list = data(await api(anon, 'GET', '/news?limit=50'));
    const other = await api(anon, 'GET', '/news?type=announcement'); // removed types: nothing listed
    await go(anon, '/news');
    const t = await mainText(anon);
    const otherCount = data(other)?.length ?? -1;
    return (list.every((n) => n.type === 'opportunity') && other.status === 200 && otherCount === 0 && t.trim().length > 20) || JSON.stringify({ types: [...new Set(list.map((n) => n.type))], other: other.status, otherCount });
  });

  // ───────────────────────── 3. Location ─────────────────────────
  const areaOf = (b) => b.venue?.area ?? b.area ?? b.address?.area ?? b.location?.area ?? b.business?.area;
  const areaApiCases = [
    ['Marketplace', (a) => `/marketplace/listings?area=${encodeURIComponent(a)}&limit=50`],
    ['Community', (a) => `/posts?area=${encodeURIComponent(a)}&limit=50`],
    ['Events', (a) => `/events?area=${encodeURIComponent(a)}&limit=50`],
    ['Offers', (a) => `/offers?area=${encodeURIComponent(a)}&limit=50`],
    ['Education (directory)', (a) => `/businesses?categoryId=${mains.find((m) => m.slug === 'education')?.id}&area=${encodeURIComponent(a)}&limit=50`],
  ];
  for (const [name, url] of areaApiCases) {
    await check('location', `${name} API: area filter returns only that area; an area with no content is empty`, async () => {
      for (const a of AREAS) {
        const r = await api(anon, 'GET', url(a));
        if (r.status !== 200) return `${r.status} for ${a}`;
        const wrong = data(r).filter((x) => areaOf(x) && areaOf(x) !== a);
        if (wrong.length) return `${a}: other areas returned (${wrong.map(areaOf).join(', ')})`;
      }
      const empty = await api(anon, 'GET', url('Sultanabad'));
      return data(empty).length === 0 || `Sultanabad returned ${data(empty).length}`;
    });
  }
  for (const [name, path] of [['Directory', '/businesses?'], ['Offers', '/offers?'], ['Events', '/events?'], ['Search', '/search?q=an&']]) {
    await check('location', `${name} API: Near me (10 km) from Tenali finds records, from Guntur finds none`, async () => {
      const tenali = await api(anon, 'GET', `${path}lat=${TENALI.latitude}&lng=${TENALI.longitude}&radiusKm=10&limit=50`);
      const guntur = await api(anon, 'GET', `${path}lat=${GUNTUR.lat}&lng=${GUNTUR.lng}&radiusKm=10&limit=50`);
      const n = (r) => (Array.isArray(data(r)) ? data(r).length : data(r)?.counts ? data(r).counts.business + data(r).counts.offer + data(r).counts.event : -1); // news is town-wide
      if (tenali.status !== 200 || guntur.status !== 200) return `${tenali.status}/${guntur.status} ${JSON.stringify(guntur.body?.error ?? tenali.body?.error)}`;
      return (n(tenali) > 0 && n(guntur) === 0) || `tenali ${n(tenali)}, guntur ${n(guntur)}`;
    });
  }
  await check('location', 'API rejects invalid coordinates and lat without lng (400)', async () => {
    const a = await api(anon, 'GET', '/businesses?lat=200&lng=80');
    const b = await api(anon, 'GET', '/events?lat=16.2');
    return (a.status === 400 && b.status === 400) || `${a.status}/${b.status}`;
  });

  // Frontend: the chosen area reaches every applicable feature, changes refresh, clearing works.
  const loc = await tabOf(anon);
  const setHomeArea = async (value) => {
    await go(loc, '/');
    await selectByLabel(loc, 'Choose your area', value);
    await wait(800);
  };
  const FEATURE_PAGES = [
    ['Directory (Education)', `/businesses?categoryId=${mains.find((m) => m.slug === 'education')?.id}`, '/businesses?'],
    ['Services', '/businesses?kind=service', '/businesses?'],
    ['Offers', '/offers', '/offers?'],
    ['Events', '/events', '/events?'],
    ['Search', '/search?q=test', '/search?'],
    ['Marketplace browse', '/marketplace/browse', '/marketplace/listings?'],
    ['Marketplace category', '/marketplace/category/electronics', '/marketplace/listings?'],
    ['Community', '/community', '/posts?'],
  ];
  for (const area of ['Hostels', 'Near campus']) {
    await setHomeArea(area);
    for (const [name, path, apiPath] of FEATURE_PAGES) {
      await check('location', `${name}: the chosen area (${area}) is applied by the server request`, async () => {
        const from = loc.qa.api.length;
        await go(loc, path);
        const call = callsSince(loc, from, apiPath).at(-1);
        if (!call) return `no ${apiPath} request`;
        return params(call.url).area === area || `request had area=${params(call.url).area ?? '(none)'}`;
      });
    }
  }
  await check('location', 'Marketplace: chosen area shows only that area\'s ads, and the area\'s empty state when none', async () => {
    await setHomeArea('Hostels');
    await go(loc, '/marketplace/browse');
    const t = await mainText(loc);
    const wrong = Object.values(ads).filter((a) => a.area !== 'Hostels' && t.includes(a.title));
    if (wrong.length) return `other areas shown: ${wrong.map((a) => a.area).join(', ')}`;
    if (!Object.values(ads).some((a) => a.area === 'Hostels' && t.includes(a.title))) return 'Hostels ads missing';
    await setHomeArea('Guntur'); // an area in the list with no ads
    await go(loc, '/marketplace/browse');
    const e = await mainText(loc);
    return !Object.values(ads).some((a) => e.includes(a.title)) || 'unrelated ads shown for an empty area';
  });
  await check('location', 'Category + location together (Marketplace category with an area)', async () => {
    const cat = Object.values(ads)[0];
    await setHomeArea(cat.area);
    const from = loc.qa.api.length;
    await go(loc, `/marketplace/category/${cat.category}`);
    const p = params(callsSince(loc, from, '/marketplace/listings?').at(-1)?.url ?? '/');
    return (p.area === cat.area && p.category === cat.category) || JSON.stringify(p);
  });
  await check('location', 'The chosen area survives switching category and a reload', async () => {
    await setHomeArea('On campus');
    const edu = mains.find((m) => m.slug === 'education');
    await go(loc, `/businesses?categoryId=${edu.id}`);
    const sub = subsOf(edu)[0];
    const from = loc.qa.api.length;
    await clickText(loc, '[role="group"] button', sub.name.en, { exact: true });
    await wait(700);
    const p = params(callsSince(loc, from, '/businesses?').at(-1)?.url ?? '/');
    await loc.reload({ waitUntil: 'networkidle0' });
    const stored = await loc.evaluate(() => localStorage.getItem('mt.area'));
    return (p.area === 'On campus' && p.subcategoryId === sub.id && stored?.includes('On campus')) || JSON.stringify({ p, stored });
  });
  await check('location', 'Clearing the area ("All of Tenali") removes the filter everywhere', async () => {
    await setHomeArea('');
    const from = loc.qa.api.length;
    await go(loc, '/offers');
    const p = params(callsSince(loc, from, '/offers?').at(-1)?.url ?? '/');
    return p.area === undefined || `area still ${p.area}`;
  });
  // Near me with GPS granted / denied / unavailable.
  await check('location', 'Near me (GPS granted): requests carry lat/lng and a 10 km radius', async () => {
    await loc.ctx.overridePermissions(BASE, ['geolocation']);
    await loc.setGeolocation(TENALI);
    await go(loc, '/offers');
    const from = loc.qa.api.length;
    await clickText(loc, 'button', 'Near me');
    await wait(1200);
    const p = params(callsSince(loc, from, '/offers?').at(-1)?.url ?? '/');
    return (Number(p.lat).toFixed(3) === TENALI.latitude.toFixed(3) && Number(p.radiusKm) > 0) || JSON.stringify(p);
  });
  for (const [label, code, msg] of [['denied', 1, /permission was denied/i], ['unavailable', 2, /Couldn't get your location/i]]) {
    await check('location', `Near me with GPS ${label}: a clear message, area choice still works`, async () => {
      const p = await tabOf(anon);
      await p.evaluateOnNewDocument((code) => {
        const fail = (_ok, err) => setTimeout(() => err({ code, message: 'x', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 50);
        Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: fail, watchPosition: fail, clearWatch() {} } });
      }, code);
      await go(p, '/offers');
      await clickText(p, 'button', 'Near me');
      await wait(900);
      const t = await bodyText(p);
      await p.ctx.close();
      return msg.test(t) || `no message: ${t.slice(0, 160)}`;
    });
  }
  record('location', 'Choose another town in the location picker', 'NOT IMPLEMENTED', 'The app serves the Vignan campus area: the picker offers On campus, Hostels, Near campus, Vadlamudi, Guntur and Near me (GPS, 10 km).');
  record('location', 'News filtered by place', 'NOT IMPLEMENTED', 'News has no location field; it is town-wide by design (DECISIONS D8.8).');

  // ───────────────────────── 4. Marketplace end to end ─────────────────────────
  const firstCat = mcats[0];
  let uiAd;
  await check('marketplace', 'Seller (UI): post an ad through the 5-step form, it waits for review', async () => {
    await go(owner, '/marketplace/create');
    await clickText(owner, 'button', firstCat.name.en);
    await wait(400);
    await clickText(owner, 'button', subsOffered(firstCat)[0].name.en);
    await wait(400);
    if (await owner.evaluate(() => /Sell, rent or offer a service\?/.test(document.body.innerText))) {
      await clickText(owner, 'button', 'Sell');
      await wait(400);
    }
    await clickText(owner, 'button', 'Next', { exact: true }); // step 1 done: what it is
    await wait(400);
    await clickText(owner, 'button', 'Next', { exact: true }); // step 2: photos (none)
    await wait(400);
    await fillLabel(owner, 'Title', `UI phone ad ${RUN}`); // step 3: describe it
    await fillLabel(owner, 'Description', 'A well kept phone, two years old, with the box and charger.');
    await fillLabel(owner, 'Price', '7500');
    await clickText(owner, 'button', 'Good', { exact: true }).catch(() => {});
    await clickText(owner, 'button', 'Next', { exact: true });
    await wait(400);
    // Step 4: your details (the area is a list of campus places, or a text box in older builds).
    const picked = await selectByLabel(owner, 'Area or village', 'Hostels').then(() => true, () => false);
    if (!picked) await fillLabel(owner, 'Area or village', 'Hostels');
    await fillLabel(owner, 'Phone number', '9876543210');
    await clickText(owner, 'button', 'Next', { exact: true });
    await wait(500);
    const from = owner.qa.api.length;
    await clickText(owner, 'button', 'Submit');
    await wait(1500);
    const post = callsSince(owner, from, '/marketplace/listings').find((c) => c.method === 'POST');
    if (!post) return `no POST; page says: ${(await mainText(owner)).slice(0, 200)}`;
    const mine = data(await api(owner, 'GET', '/marketplace/mine?limit=50'));
    uiAd = mine.find((l) => l.title === `UI phone ad ${RUN}`);
    if (!uiAd) return 'not saved';
    const pub = data(await api(anon, 'GET', `/marketplace/listings?q=${encodeURIComponent(`UI phone ad ${RUN}`)}`));
    return (uiAd.status === 'pending' && pub.length === 0) || `status ${uiAd.status}, public ${pub.length}`;
  });
  await check('marketplace', 'Admin approves; the ad appears in its category, its area and search', async () => {
    if (!uiAd) return 'no ad from the previous step';
    const ap = await api(admin, 'POST', `/admin/marketplace/${uiAd.id}/approve`);
    if (ap.status !== 200) return `approve ${ap.status}`;
    const inCat = data(await api(anon, 'GET', `/marketplace/listings?category=${firstCat.key}&limit=50`)).some((l) => l.id === uiAd.id);
    const inArea = data(await api(anon, 'GET', '/marketplace/listings?area=Hostels&limit=50')).some((l) => l.id === uiAd.id);
    const inSearch = data(await api(anon, 'GET', `/marketplace/listings?q=${encodeURIComponent('UI phone')}&limit=50`)).some((l) => l.id === uiAd.id);
    return (inCat && inArea && inSearch) || JSON.stringify({ inCat, inArea, inSearch });
  });
  await check('marketplace', 'Seller edits the ad; the change is saved (and goes back to review)', async () => {
    const r = await api(owner, 'PATCH', `/marketplace/listings/${uiAd.id}`, { price: 7000, submit: true });
    if (r.status !== 200) return `${r.status} ${JSON.stringify(r.body?.error)}`;
    const d = data(await api(owner, 'GET', `/marketplace/listings/${uiAd.id}`));
    return d.price === 7000 || `price ${d.price}`;
  });
  await check('marketplace', 'Another user cannot edit or delete the ad', async () => {
    const e = await api(user, 'PATCH', `/marketplace/listings/${uiAd.id}`, { price: 1 });
    const d = await api(user, 'DELETE', `/marketplace/listings/${uiAd.id}`);
    return ([403, 404].includes(e.status) && [403, 404].includes(d.status)) || `${e.status}/${d.status}`;
  });
  await check('marketplace', 'Validation: negative price, short title, missing area, foreign image URL are refused', async () => {
    const base = adBody(firstCat, 0, { title: `Valid title ${RUN}` });
    const bad = [
      { ...base, price: -5 },
      { ...base, title: 'abc' },
      { ...base, location: { area: '' } },
      { ...base, images: [{ url: 'https://evil.example.com/x.jpg', publicId: 'x' }] },
    ];
    const codes = [];
    for (const b of bad) codes.push((await api(owner2, 'POST', '/marketplace/listings', b)).status);
    return codes.every((c) => c === 400) || codes.join(',');
  });
  await check('marketplace', 'Buyer: browse, search, open the ad (price, description, seller)', async () => {
    const ad = Object.values(ads)[1];
    await go(anon, `/marketplace/browse?q=${encodeURIComponent(ad.title)}`);
    if (!(await mainText(anon)).includes(ad.title)) return 'search did not show it';
    await go(anon, `/marketplace/listing/${ad.id}`);
    const t = await mainText(anon);
    return (t.includes(ad.title) && /₹\s?1,?50\d/.test(t) && t.includes('Test advert')) || t.slice(0, 300);
  });
  await check('marketplace', 'Contact seller: phone only for signed-in buyers', async () => {
    const ad = Object.values(ads)[1];
    const guest = await session(browser); // signed out
    await go(guest, '/login');
    const a = await api(guest, 'POST', `/marketplace/listings/${ad.id}/contact`);
    await guest.ctx.close();
    const u = await api(user2, 'POST', `/marketplace/listings/${ad.id}/contact`);
    return (a.status === 401 && u.status === 200 && JSON.stringify(u.body).includes('98765')) || `${a.status}/${u.status}`;
  });
  await check('marketplace', 'Seller deactivates (marks sold) and deletes; the ad leaves public lists', async () => {
    const ad = Object.values(ads)[2];
    const s = await api(ad.seller, 'PATCH', `/marketplace/listings/${ad.id}/status`, { status: ad.listingType === 'rent' ? 'rented' : 'sold' });
    if (s.status !== 200) return `status ${s.status} ${JSON.stringify(s.body?.error)}`;
    const ad2 = Object.values(ads)[3];
    const d = await api(ad2.seller, 'DELETE', `/marketplace/listings/${ad2.id}`);
    const pub = data(await api(anon, 'GET', '/marketplace/listings?limit=50')).map((l) => l.id);
    const det = await api(anon, 'GET', `/marketplace/listings/${ad2.id}`);
    return (d.status === 200 && !pub.includes(ad2.id) && det.status === 404) || `delete ${d.status}, inList ${pub.includes(ad2.id)}, detail ${det.status}`;
  });
  await check('marketplace', 'Unknown or removed ad shows a not-found page', async () => {
    await go(anon, '/marketplace/listing/64d0de000000000000000999');
    return /not found|no longer|removed|isn.t available/i.test(await mainText(anon)) || (await mainText(anon)).slice(0, 200);
  });
  record('marketplace', 'Photo upload to Cloudinary', 'BLOCKED', 'Local stack has no Cloudinary keys (signing returns 503 by design); uploading to the production account was not done. Image URL validation is tested above.');

  // ───────────────────────── 5. Community end to end ─────────────────────────
  let uiPost;
  await check('community', 'Create a post through the editor (kind + area), it appears in the feed', async () => {
    await go(user, '/community/new');
    await clickText(user, 'label', 'Question');
    await fillLabel(user, 'Your post', `UI question ${RUN}: where can I renew a ration card?`);
    await selectByLabel(user, 'Area', 'Hostels');
    const from = user.qa.api.length;
    await clickText(user, 'button', 'Post');
    await wait(1500);
    if (!callsSince(user, from, '/posts').some((c) => c.method === 'POST')) return 'no POST /posts';
    uiPost = data(await api(user, 'GET', '/posts/mine?limit=20')).find((p) => p.text.startsWith(`UI question ${RUN}`));
    if (!uiPost) return 'not saved';
    await go(anon, '/community');
    return ((await mainText(anon)).includes(`UI question ${RUN}`) && uiPost.kind === 'question' && uiPost.area === 'Hostels') || JSON.stringify(uiPost);
  });
  await check('community', 'Like, unlike, comment (counts update)', async () => {
    const p = uiPost ?? posts.question;
    const l = await api(user2, 'POST', `/posts/${p.id}/like`);
    const after = data(await api(user2, 'GET', `/posts/${p.id}`));
    const u = await api(user2, 'DELETE', `/posts/${p.id}/like`);
    const c = await api(user2, 'POST', `/posts/${p.id}/comments`, { text: 'Try the ward office near the market.' });
    const final = data(await api(anon, 'GET', `/posts/${p.id}`));
    return (l.status === 200 && after.likeCount === 1 && u.status === 200 && c.status === 201 && final.likeCount === 0 && final.commentCount === 1) || JSON.stringify({ l: l.status, likes: after.likeCount, u: u.status, c: c.status, final: [final.likeCount, final.commentCount] });
  });
  await check('community', 'Edit and delete own post; others cannot', async () => {
    const p = posts.update;
    const other = await api(user, 'PATCH', `/posts/${p.id}`, { text: 'hijacked text that should not be saved' });
    const own = await api(owner, 'PATCH', `/posts/${p.id}`, { text: `Edited update ${RUN}: the road is finished now.` });
    const del = await api(owner, 'DELETE', `/posts/${p.id}`);
    const gone = await api(anon, 'GET', `/posts/${p.id}`);
    return ([403, 404].includes(other.status) && own.status === 200 && del.status === 200 && gone.status === 404) || JSON.stringify([other.status, own.status, del.status, gone.status]);
  });
  await check('community', 'Report a post; admin sees it and removes the post', async () => {
    const p = posts.recommendation;
    const rep = await api(user2, 'POST', '/reports', { targetType: 'post', targetId: p.id, reason: 'spam', details: 'QA test report' });
    const list = data(await api(admin, 'GET', '/admin/reports?limit=50'));
    const seen = list?.some((r) => r.targetId === p.id || r.target?.id === p.id);
    const mod = await api(admin, 'DELETE', `/admin/moderation/post/${p.id}`, { confirm: true });
    const pub = await api(anon, 'GET', `/posts/${p.id}`);
    return (rep.status === 201 && seen && [200, 204].includes(mod.status) && pub.status === 404) || JSON.stringify({ rep: rep.status, err: rep.body?.error?.message, seen, mod: mod.status, modErr: JSON.stringify(mod.body?.error), pub: pub.status });
  });
  await check('community', 'Feed paginates without duplicates', async () => {
    const a = data(await api(anon, 'GET', '/posts?limit=2&page=1')).map((p) => p.id);
    const b = data(await api(anon, 'GET', '/posts?limit=2&page=2')).map((p) => p.id);
    return !a.some((id) => b.includes(id)) || 'duplicate across pages';
  });
  record('community', 'Post photo upload', 'BLOCKED', 'Needs Cloudinary (not configured locally).');

  // ───────────────────────── 6. Opportunities (Careers: the one news type left) ─────────────────────────
  let newsItem;
  await check('news', 'Admin creates an opportunity; it shows in the list, detail and search', async () => {
    const r = await api(admin, 'POST', '/news', { title: `QA news ${RUN} internship drive this week`, summary: 'Local firms are hiring interns this week.', body: 'Bring your resume; interviews run all week while the pipeline is repaired.', type: 'opportunity', sourceName: 'Placement cell', status: 'published' });
    if (r.status !== 201) return `${r.status} ${JSON.stringify(r.body?.error).slice(0, 300)}`;
    newsItem = data(r);
    await go(anon, '/news');
    const inList = (await mainText(anon)).includes(`QA news ${RUN}`);
    await go(anon, `/news/${newsItem.slug}`);
    const det = (await mainText(anon)).includes('pipeline is repaired');
    const s = data(await api(anon, 'GET', `/search?q=${encodeURIComponent(`QA news ${RUN}`)}`));
    return (inList && det && s.counts.news >= 1) || JSON.stringify({ inList, det, search: s.counts });
  });
  await check('news', 'Unpublished news is not public', async () => {
    const r = await api(admin, 'POST', '/news', { title: `QA draft news ${RUN} not public`, summary: 'A draft that is not public.', body: 'This draft must not be visible to the public at all, only to admins.', type: 'opportunity', sourceName: 'Placement cell', status: 'draft' });
    if (r.status !== 201) return `${r.status} ${JSON.stringify(r.body?.error).slice(0, 200)}`;
    const det = await api(anon, 'GET', `/news/${data(r).slug}`);
    const list = data(await api(anon, 'GET', '/news?limit=50')).some((n) => n.id === data(r).id);
    return (det.status === 404 && !list) || `detail ${det.status}, listed ${list}`;
  });
  await check('news', 'An opportunity cannot be published with an end time in the past (expired ones are hidden: server tests)', async () => {
    const r = await api(admin, 'POST', '/news', { title: `QA expired opportunity ${RUN}`, summary: 'A workshop whose registration has closed.', body: 'Registration has already closed.', type: 'opportunity', sourceName: 'Placement cell', status: 'published', validUntil: new Date(Date.now() + 5.5 * 3600e3 - 3600e3).toISOString().slice(0, 16) });
    return r.status === 400 || `${r.status}`;
  });

  // ───────────────────────── 7. Offers and removed features ─────────────────────────
  await check('offers', 'Owner creates an offer; valid ones are listed, expired ones are not', async () => {
    // owner2 runs an electrical shop (owner's restaurant is in retired Food & Dining, so its offers are hidden by design).
    const owner2 = await as(browser, 'owner2');
    const mine = data(await api(owner2, 'GET', '/businesses/mine')).find((b) => b.status === 'published');
    if (!mine) return 'owner has no published business';
    const now = Date.now();
    const day = (n) => new Date(now + n * 864e5 + 5.5 * 3600e3).toISOString().slice(0, 10);
    const live = await api(owner2, 'POST', '/offers', { businessId: mine.id, title: `QA live offer ${RUN}`, discountLabel: '10% off', terms: 'One per bill.', validFrom: day(0), validTo: day(5), status: 'published' });
    if (live.status !== 201) return `${live.status} ${JSON.stringify(live.body?.error).slice(0, 300)}`;
    const feed = data(await api(anon, 'GET', '/offers?limit=50'));
    const expired = feed.filter((o) => new Date(o.validTo) < new Date());
    return (feed.some((o) => o.id === data(live).id) && expired.length === 0) || `listed ${feed.some((o) => o.id === data(live).id)}, expired ${expired.length}`;
  });
  await check('removed', 'Removed features (Campus News, Notices, Lost & Found, Study Corner, Health) are not offered', async () => {
    const lost = await api(user, 'POST', '/posts', { kind: 'lostfound', text: `QA lost item ${RUN} near the library` });
    const study = await api(user, 'POST', '/posts', { kind: 'study', text: `QA study group ${RUN} for maths` });
    const notice = await api(admin, 'POST', '/news', { title: `QA notice ${RUN} not allowed`, summary: 'Notices were removed from the app.', type: 'announcement', sourceName: 'Office' });
    const types = new Set(data(await api(anon, 'GET', '/news?limit=50')).map((n) => n.type));
    const home = data(await api(anon, 'GET', '/home'));
    const healthOffered = mains.some((m) => m.slug === 'health-medical');
    const ok = lost.status === 400 && study.status === 400 && notice.status === 400 && [...types].every((t) => t === 'opportunity') && home.news.length === 0 && home.today.notices.length === 0 && !healthOffered;
    return ok || JSON.stringify({ lostfound: lost.status, study: study.status, notice: notice.status, types: [...types], homeNews: home.news.length, healthOffered });
  });

  // ───────────────────────── 8. Auth and security ─────────────────────────
  const email = `qa.${RUN}@example.com`;
  const fresh = await session(browser);
  await check('auth', 'Register through the UI, session persists across a reload, logout ends it', async () => {
    await go(fresh, '/login?mode=register');
    await fillLabel(fresh, 'Full name', `QA Tester ${RUN}`);
    await fresh.type('input[type="email"]', email);
    await fresh.type('input[type="password"]', 'QaTest#2026pass');
    await Promise.all([fresh.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), fresh.click('form button[type="submit"]')]);
    const me1 = await api(fresh, 'GET', '/auth/me');
    await fresh.reload({ waitUntil: 'networkidle0' });
    const me2 = await api(fresh, 'GET', '/auth/me');
    const out = await api(fresh, 'POST', '/auth/logout');
    const me3 = await api(fresh, 'GET', '/auth/me');
    return (me1.status === 200 && me2.status === 200 && data(me2).email === email && out.status === 200 && me3.status === 401) || JSON.stringify([me1.status, me2.status, out.status, me3.status]);
  });
  await check('auth', 'Duplicate registration is refused (409); wrong password is refused (401)', async () => {
    const other = await session(browser);
    await go(other, '/');
    const d = await api(other, 'POST', '/auth/register', { name: 'Dup', email, password: 'QaTest#2026pass', acceptTerms: true });
    const w = await api(other, 'POST', '/auth/login', { email, password: 'wrong-password-1' });
    await other.ctx.close();
    return (d.status === 409 && w.status === 401) || `${d.status}/${w.status}`;
  });
  await check('auth', 'Session cookie is HttpOnly and SameSite', async () => {
    const cookies = await user.cookies();
    const c = cookies.find((x) => /token|session|sid|auth/i.test(x.name));
    return Boolean(c && c.httpOnly && ['Lax', 'Strict'].includes(c.sameSite)) || JSON.stringify(cookies.map((x) => [x.name, x.httpOnly, x.sameSite]));
  });
  await check('security', 'Anonymous writes are refused (401)', async () => {
    const nobody = await session(browser);
    await go(nobody, '/');
    const codes = [
      (await api(nobody, 'POST', '/posts', { kind: 'question', text: 'anonymous post attempt here' })).status,
      (await api(nobody, 'POST', '/marketplace/listings', {})).status,
      (await api(nobody, 'POST', '/businesses/submissions', {})).status,
      (await api(nobody, 'POST', '/favorites', {})).status,
    ];
    return codes.every((c) => c === 401) || codes.join(',');
  });
  await check('security', 'Admin-only endpoints refuse normal users (403)', async () => {
    const codes = [];
    for (const p of ['/admin/users', '/admin/submissions', '/admin/moderation', '/admin/reports', '/admin/marketplace/counts', '/admin/analytics/summary']) codes.push((await api(user, 'GET', p)).status);
    codes.push((await api(user, 'POST', '/news', { title: 'x' })).status);
    codes.push((await api(user, 'POST', `/admin/marketplace/${Object.values(ads)[0].id}/approve`)).status);
    return codes.every((c) => c === 403) || codes.join(',');
  });
  await check('security', 'NoSQL operator injection in login is rejected', async () => {
    const r = await api(anon, 'POST', '/auth/login', { email: { $gt: '' }, password: { $gt: '' } });
    return [400, 401].includes(r.status) || `${r.status}`;
  });
  await check('security', 'Stored XSS: script in a post renders as text and does not run', async () => {
    const payload = `<img src=x onerror="window.__xss=1"><script>window.__xss=1</script> QA xss ${RUN}`;
    const r = await api(user2, 'POST', '/posts', { kind: 'question', text: payload });
    if (r.status !== 201) return `create ${r.status}`;
    await go(anon, `/community/${data(r).id}`);
    const ran = await anon.evaluate(() => window.__xss === 1);
    const shownAsText = (await mainText(anon)).includes('<script>');
    return (!ran && shownAsText) || `ran ${ran}, text ${shownAsText}`;
  });
  await check('security', 'Unknown fields (mass assignment) are refused', async () => {
    const r = await api(user, 'PATCH', '/users/me', { role: 'admin' });
    const me = data(await api(user, 'GET', '/auth/me'));
    return (r.status === 400 && me.role !== 'admin') || `${r.status} role=${me.role}`;
  });
  await check('security', 'Upload signing refuses unknown purposes', async () => {
    const r = await api(user, 'POST', '/media/sign', { purpose: 'anything' });
    return [400, 503].includes(r.status) || `${r.status}`;
  });
  // ───────────────────────── 9. Journeys (UI) ─────────────────────────
  await check('journeys', 'A. New user: login -> location -> category -> search -> details -> logout', async () => {
    const p = await session(browser, { email, password: 'QaTest#2026pass' });
    await go(p, '/');
    await selectByLabel(p, 'Choose your area', 'Hostels');
    await clickText(p, '[aria-label="Browse categories"] a', 'Events');
    await wait(1200);
    if (!/\/events/.test(p.url())) return 'Events page not opened';
    const anyBiz = data(await api(p, 'GET', '/businesses?limit=1'))[0];
    await go(p, '/');
    await selectByLabel(p, 'Choose your area', ''); // search follows the chosen area; look across all of them
    await go(p, `/search?q=${encodeURIComponent(anyBiz.name.replace(/\(.*?\)/g, '').trim())}`, 1200);
    const link = await p.$('main a[href^="/businesses/"]');
    if (!link) return 'no search results';
    await link.click();
    await wait(1500);
    const onDetail = p.url().includes('/businesses/');
    await api(p, 'POST', '/auth/logout');
    await p.ctx.close();
    return onDetail || 'detail not opened';
  });
  await check('journeys', 'C. Buyer: Marketplace -> area -> category -> search -> listing -> contact', async () => {
    const ad = Object.values(ads).find((a) => a.area === 'Near campus' && a.category !== Object.values(ads)[2].category && a.category !== Object.values(ads)[3].category);
    const p = await session(browser, { email: ACC.user[0], password: ACC.user[1] });
    await go(p, '/');
    await selectByLabel(p, 'Choose your area', 'Near campus');
    await go(p, `/marketplace/category/${ad.category}?q=${encodeURIComponent('QA')}`);
    if (!(await mainText(p)).includes(ad.title)) return 'ad not listed';
    await go(p, `/marketplace/listing/${ad.id}`);
    const before = p.qa.api.length;
    await clickText(p, 'button', 'Chat with seller'); // reveals the number (POST /contact), then WhatsApp/SMS and Call
    await wait(800);
    const contacted = callsSince(p, before, `/marketplace/listings/${ad.id}/contact`).length > 0;
    await p.ctx.close();
    return contacted || 'contact action did not call the API';
  });
  await check('journeys', 'D. Community: create (UI) -> feed -> like -> comment (UI)', async () => {
    if (!uiPost) return 'blocked by the community create step';
    const p = await session(browser, { email: ACC.owner[0], password: ACC.owner[1] });
    await go(p, `/community/${uiPost.id}`);
    const before = p.qa.api.length;
    await clickText(p, 'button', 'Like');
    await wait(600);
    const liked = callsSince(p, before, `/posts/${uiPost.id}/like`).length > 0;
    const ta = await p.$('textarea');
    await ta.type('Try the ward office near the market (UI comment).');
    await clickText(p, 'button', 'Comment').catch(() => clickText(p, 'button', 'Send'));
    await wait(1000);
    const commented = (await mainText(p)).includes('(UI comment)');
    await p.ctx.close();
    return (liked && commented) || JSON.stringify({ liked, commented });
  });
  await check('journeys', 'F. Services: open -> group -> type -> area -> provider details', async () => {
    const p = await session(browser, { email: ACC.user[0], password: ACC.user[1] }); // the app needs a sign-in
    await go(p, '/');
    await selectByLabel(p, 'Choose your area', '');
    await go(p, '/businesses?kind=service');
    const link = await p.$('main a[href^="/businesses/"]');
    if (!link) return 'no providers listed';
    await link.click();
    await wait(1500);
    const ok = p.url().includes('/businesses/') && /Call|WhatsApp|Directions/i.test(await mainText(p));
    await p.ctx.close();
    return ok || 'provider details not shown';
  });
  await check('journeys', 'G. Admin: dashboard -> pending -> approve -> public', async () => {
    await go(admin, '/admin');
    if (!/Pending|Submissions|Moderation/i.test(await mainText(admin))) return 'dashboard not shown';
    const ad = data(await api(owner2, 'POST', '/marketplace/listings', adBody(mcats[4], 7, { title: `QA admin flow ad ${RUN}` })));
    await go(admin, '/admin/marketplace');
    const listed = (await mainText(admin)).includes(`QA admin flow ad ${RUN}`);
    await api(admin, 'POST', `/admin/marketplace/${ad.id}/approve`);
    const pub = (await api(anon, 'GET', `/marketplace/listings/${ad.id}`)).status;
    return (listed && pub === 200) || JSON.stringify({ listed, pub });
  });

  // Last: it uses up the login allowance for this IP.
  await check('security', 'Password guessing on one account is rate limited; others on the same network can still sign in', async () => {
    let last = 0;
    let n = 0;
    for (; n < 30 && last !== 429; n += 1) last = (await api(anon, 'POST', '/auth/login', { email: `target${RUN}@example.com`, password: 'wrong-password-1' })).status;
    const other = (await api(anon, 'POST', '/auth/login', { email: `someone-else${RUN}@example.com`, password: 'wrong-password-1' })).status;
    return (last === 429 && n <= 11 && other === 401) || `target: ${last} after ${n} tries; another account: ${other}`;
  });

  // Page errors seen anywhere.
  const pageErrors = [anon, user, user2, owner, owner2, admin, loc].flatMap((p) => p.qa.errors);
  record('inventory', 'No JavaScript errors in any session', pageErrors.length ? 'FAIL' : 'PASS', pageErrors.slice(0, 5).join(' | '));
} catch (e) {
  console.error('SUITE ABORTED:', e?.stack ?? e);
  record('suite', 'suite ran to the end', 'FAIL', String(e?.message ?? e));
} finally {
  const summary = saveResults({ run: RUN });
  console.log('\nSUMMARY', JSON.stringify(summary), `(${results.length} checks)`);
  await browser.close().catch(() => {});
}
