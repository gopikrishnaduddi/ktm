// Everything the page says and shows, in one place.
import points from './bike-points.json';

const inr = new Intl.NumberFormat('en-IN');
export const rupees = (n) => `₹${inr.format(n)}`;

// Menu links, in page order. Header, phone menu and footer all use this list.
export const MENU = [
  { id: 'home', label: 'Home' },
  { id: 'bikes', label: 'Bikes' },
  { id: 'riders', label: 'Riders' },
  { id: 'types', label: 'Types' },
  { id: 'engineering', label: 'Engineering' },
  { id: 'blogs', label: 'Blogs' },
  { id: 'trade', label: 'Trade' },
  { id: 'contact', label: 'Contact' },
];

export const FINISHES = [
  // orange: what the orange parts become; panel / trim: for bikes with a paint mask
  { id: 'factory-orange', name: 'Factory orange', swatch: '#ff6600', orange: '#ff6a00', panel: '#ff6a0a', trim: '#141518' },
  { id: 'stealth-black', name: 'Stealth black', swatch: '#26282c', orange: '#2b2c31', panel: '#202125', trim: '#ff6600' },
  { id: 'podium-white', name: 'Podium white', swatch: '#ece9e2', orange: '#eeebe5', panel: '#f3f0ea', trim: '#1d5fd6' },
  { id: 'factory-blue', name: 'Factory blue', swatch: '#1f63d6', orange: '#1d5fd6', panel: '#1f61d4', trim: '#f2efe9' },
];

export const LOOKS = [
  { id: 'studio', name: 'Studio' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'night', name: 'Night' },
];

// Data order is arrival order: the first bike rides furthest, to the right-most slot.
const RAW = [
  {
    id: '1290-super-adventure-s', name: '1290 Super Adventure S', short: '1290 SAS', numeral: '1290',
    line: 'Ready to ride. Ready to explore.', price: 2150000, power: 160, torque: 138, weight: 229,
    specs: [
      ['Engine', '1301cc, V-Twin, LC8'], ['Power', '160 HP @ 9000 rpm'], ['Torque', '138 Nm @ 6750 rpm'],
      ['Weight', '229 kg (kerb)'], ['Fuel capacity', '23 L'], ['Seat height', '849 mm'],
    ],
  },
  {
    id: '1390-super-duke-r', name: '1390 Super Duke R', short: '1390 SDR', numeral: '1390',
    line: 'Ready to race. Ready to win.', price: 2400000, power: 190, torque: 145, weight: 197,
    specs: [
      ['Engine', '1350cc, V-Twin, LC8'], ['Power', '190 HP @ 10,000 rpm'], ['Torque', '145 Nm @ 8000 rpm'],
      ['Weight', '197 kg (kerb)'], ['Fuel capacity', '17.5 L'], ['Seat height', '834 mm'],
    ],
  },
  {
    id: '350-exc-f', name: '350 EXC-F', short: '350 EXC-F', numeral: '350',
    line: 'Ready to climb. Ready to conquer.', price: 1250000, power: 43, torque: 44, weight: 111,
    specs: [
      ['Engine', '350cc, Single-cyl, SOHC'], ['Power', '43 HP @ 9000 rpm'], ['Torque', '44 Nm @ 7000 rpm'],
      ['Weight', '111 kg (dry)'], ['Fuel capacity', '9.5 L'], ['Seat height', '955 mm'],
    ],
  },
  {
    id: '390-enduro-r', name: '390 Enduro R', short: '390 Enduro R', numeral: '390',
    line: 'Ready to ride. Ready to dominate.', price: 450000, power: 44, torque: 39, weight: 128,
    specs: [
      ['Engine', '399cc, Single-cyl, DOHC'], ['Power', '44 HP @ 8500 rpm'], ['Torque', '39 Nm @ 7000 rpm'],
      ['Weight', '128 kg (dry)'], ['Fuel capacity', '9 L'], ['Seat height', '890 mm'],
    ],
  },
  {
    id: 'rc-390', name: 'RC 390', short: 'RC 390', numeral: 'RC',
    line: 'Ready to race. Ready to dominate.', price: 330000, power: 43, torque: 37, weight: 172,
    specs: [
      ['Engine', '399cc, Single-cyl, DOHC'], ['Power', '43 HP @ 9000 rpm'], ['Torque', '37 Nm @ 7000 rpm'],
      ['Weight', '172 kg (kerb)'], ['Fuel capacity', '13.7 L'], ['Seat height', '824 mm'],
    ],
  },
];

export const BIKES = RAW.map((b) => {
  const p = points[b.id];
  return {
    ...b,
    priceText: rupees(b.price),
    photo: `/media/bikes/${b.id}.webp`,
    photoSmall: `/media/bikes/${b.id}-sm.webp`,
    map: `/media/bikes/${b.id}-map.webp`,
    mask: p.mask ? `/media/bikes/${b.id}-mask.webp` : null,
    size: p.size,                 // photo width and height in pixels
    rear: p.rear,                 // rear tyre contact, shares of width/height from the top left
    front: p.front,               // front tyre contact
    headlight: p.headlight,       // headlight centre
    photoFinish: p.photoFinish,   // the finish the photo already wears
  };
});

export const bikeById = (id) => BIKES.find((b) => b.id === id);

export const HERO_MESSAGES = [
  { from: 0, to: 0.14, align: 'center', kicker: 'KTM Bikeville', title: 'Ready to Race', text: 'Scroll to begin the ride.' },
  { from: 0.18, to: 0.42, align: 'left', title: 'Engineered in Austria', text: 'Every KTM begins with obsessive engineering: race-proven parts, built to outlast the road.' },
  { from: 0.46, to: 0.7, align: 'right', title: 'Built for Every Terrain', text: "From city streets to backcountry trails, there's a KTM designed for how you ride." },
  { from: 0.74, to: 1.01, align: 'left', title: 'Join the Orange Army', text: 'Millions of riders worldwide trust KTM to deliver on the promise: Ready to Race.' },
];

export const HERO_STATS = [
  { value: 25, suffix: '+', label: 'Years racing', icon: 'trophy' },
  { value: 500, suffix: '+', label: 'Bikes delivered', icon: 'gauge' },
  { value: 50, suffix: '+', label: 'Cities served', icon: 'pin' },
];

export const OFFERS = [
  'Free delivery on orders over ₹50,000',
  'Easy EMI from ₹4,999 a month',
  '100% genuine KTM parts',
  'New: 1390 Super Duke R now available',
  'Free 3 services on every new bike',
];

export const TYPES = [
  { id: 'adventure', name: 'Adventure', line: 'Leave the road whenever it suits you.', bikes: ['390-enduro-r', '1290-super-adventure-s'] },
  { id: 'naked', name: 'Naked', line: 'No fairing. Nothing between you and the torque.', bikes: ['1390-super-duke-r'] },
  { id: 'enduro', name: 'Enduro', line: 'Rocks, roots and mud, and light enough to enjoy them.', bikes: ['350-exc-f', '390-enduro-r'] },
  { id: 'street', name: 'Street', line: 'Weekday commute, weekend corners.', bikes: ['rc-390'] },
  { id: 'touring', name: 'Touring', line: 'Big tank, tall screen, all day in the saddle.', bikes: ['1290-super-adventure-s'] },
];

export const ROOMS = [
  { id: 'dirt', name: 'Dirt', line: 'Enduro and motocross' },
  { id: 'track', name: 'Track', line: 'Race-bred, flat out' },
  { id: 'street', name: 'Street', line: 'Stunts, corners, commutes' },
  { id: 'trust', name: 'Trust', line: 'What you get from us' },
];

export const RIDER_PHOTOS = [
  { id: 'superman', src: '/media/riders/superman.webp', title: 'Superman', caption: 'hands off, feet off, nothing but sky', room: 'dirt' },
  { id: 'pine-run', src: '/media/riders/pine-run.webp', title: 'Pine run', caption: 'loose dirt and no line to follow', room: 'dirt' },
  { id: 'flat-out', src: '/media/riders/flat-out.webp', title: 'Flat out', caption: 'through the smoke, still on the gas', room: 'track' },
  { id: 'full-tuck', src: '/media/riders/full-tuck.webp', title: 'Full tuck', caption: 'the view most riders get', room: 'track' },
  { id: 'wheelie', src: '/media/riders/wheelie.webp', title: 'Wheelie', caption: 'power the moment you ask for it', room: 'street' },
  { id: 'stoppie', src: '/media/riders/stoppie.webp', title: 'Stoppie', caption: 'all the weight on one wheel', room: 'street' },
];

export const PROMISES = ['Only genuine KTM parts', 'Certified technicians', 'Delivery across India', 'Easy EMI options'];

export const TRUST_TEXT = 'From your first test ride to years of after-sales service, Bikeville stands behind every KTM we sell, with a dealership network you can rely on.';

export const REELS = [
  { id: 'up-close', tag: 'Up close', title: 'Super Duke, piece by piece', place: 'atharva_outrider', story: 'Every bolt, weld and edge of the 1390, one slow pass at a time. The light does the talking.', bike: '1390-super-duke-r', exact: true },
  { id: 'wheelie', tag: 'Wheelie', title: 'One wheel will do', place: 'Country lane', story: 'It rolls past the fields, lifts the front and leaves it there. The last pass goes right by the lens.', bike: '350-exc-f', exact: false },
  { id: 'burnout', tag: 'Burnout', title: 'Upside down burnout', place: 'Workshop yard', story: 'Rear tyre lit, rider on his hands. The smoke clears long after the bike has gone quiet.', bike: '390-enduro-r', exact: false },
  { id: 'open-road', tag: 'Open road', title: 'Grey sky, red helmet', place: 'atharva_outrider', story: 'A wet highway, nobody else on it, and the Duke pulling through every gear.', bike: '1390-super-duke-r', exact: true },
];

export const TRADE = {
  sell: { title: 'Want to sell your bike?', text: 'Get an instant valuation and trade in towards your next KTM.', button: 'Sell now', photo: '/media/trade/sell.webp' },
  buy: { title: 'Looking for a bike?', text: 'Browse our full KTM range and find the one that fits your ride.', button: 'Find a bike', photo: '/media/trade/buy.webp' },
};

export const SHOWROOM = {
  name: 'KTM Bikeville Showroom',
  address: ['MG Road, Bengaluru', 'KA 560001'],
  hours: [['Mon – Fri', '9am – 8pm'], ['Sat – Sun', '10am – 6pm']],
  email: 'hello@ktmbikeville.com',
  socials: [
    { id: 'instagram', label: 'Instagram', href: 'https://instagram.com/' },
    { id: 'facebook', label: 'Facebook', href: 'https://facebook.com/' },
    { id: 'x', label: 'X', href: 'https://x.com/' },
  ],
};
