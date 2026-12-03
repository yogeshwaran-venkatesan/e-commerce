/**
 * Sample catalog for the demo shops. Consumed by scripts/build-seed.mjs, which
 * writes supabase/seed.sql. Prices are in PAISE. Names are {en, ta, ml}.
 * Shop configs themselves come from src/shops/<slug>.json (single source).
 *
 * Kaveri Silks and Thottam Fresh have full en/ta/ml product text; their product photos
 * are placeholders until real photography is supplied. The six Layout Layer demo
 * brands live in ./demo-brands.mjs (English product text, real photos).
 */
import { demoBrands } from './demo-brands.mjs';

const t = (en, ta, ml) => ({ en, ta, ml });

export const catalog = {
  ...demoBrands,
  'kaveri-silks': {
    categories: [
      { slug: 'silk-sarees', name: t('Silk Sarees', 'பட்டுப் புடவைகள்', 'പട്ടുസാരികൾ') },
      { slug: 'cotton-sarees', name: t('Cotton Sarees', 'பருத்திப் புடவைகள்', 'കോട്ടൺ സാരികൾ') },
      { slug: 'kurtas', name: t('Kurtas', 'குர்தாக்கள்', 'കുർത്തകൾ') },
      { slug: 'veshtis', name: t('Veshtis & Dhotis', 'வேட்டிகள்', 'മുണ്ടുകൾ') },
    ],
    products: [
      {
        slug: 'kanchipuram-silk-temple-border',
        category: 'silk-sarees',
        name: t('Kanchipuram Pure Silk Saree — Temple Border', 'காஞ்சிபுரம் தூய பட்டுப் புடவை — கோயில் பார்டர்', 'കാഞ്ചീപുരം ശുദ്ധ പട്ടുസാരി — ക്ഷേത്ര ബോർഡർ'),
        description: t(
          'Handwoven pure mulberry silk with a classic temple border and rich zari pallu. Comes with an unstitched blouse piece.',
          'கிளாசிக் கோயில் பார்டர் மற்றும் செழுமையான ஜரி முந்தானையுடன் கைத்தறியில் நெய்த தூய மல்பெரி பட்டு. தைக்கப்படாத ரவிக்கைத் துணியுடன்.',
          'ക്ലാസിക് ക്ഷേത്ര ബോർഡറും സമ്പന്നമായ സരി പല്ലുവുമുള്ള കൈത്തറി ശുദ്ധ മൾബറി പട്ട്. തയ്ക്കാത്ത ബ്ലൗസ് പീസ് ഉൾപ്പെടെ.',
        ),
        price: 1249900,
        compareAt: 1499900,
        flags: { featured: true, sale: true },
        variants: [
          { sku: 'KS-KTB-MAR', options: { colour: 'Maroon' }, stock: 6 },
          { sku: 'KS-KTB-PGR', options: { colour: 'Peacock Green' }, stock: 3 },
        ],
      },
      {
        slug: 'soft-silk-mango-butta',
        category: 'silk-sarees',
        name: t('Soft Silk Saree — Mango Butta', 'மென் பட்டுப் புடவை — மாங்காய் புட்டா', 'സോഫ്റ്റ് സിൽക്ക് സാരി — മാങ്ങ ബുട്ട'),
        description: t(
          'Lightweight soft silk with woven mango motifs. Easy to drape for weddings and festivals.',
          'நெய்த மாங்காய் வடிவங்களுடன் லேசான மென் பட்டு. திருமணம் மற்றும் விழாக்களுக்கு எளிதாக உடுத்தலாம்.',
          'നെയ്ത മാങ്ങ ഡിസൈനുകളുള്ള ഭാരം കുറഞ്ഞ സോഫ്റ്റ് സിൽക്ക്. വിവാഹങ്ങൾക്കും ഉത്സവങ്ങൾക്കും എളുപ്പത്തിൽ ഉടുക്കാം.',
        ),
        price: 699900,
        flags: { new: true },
        variants: [
          { sku: 'KS-SMB-MUS', options: { colour: 'Mustard' }, stock: 10 },
          { sku: 'KS-SMB-RAN', options: { colour: 'Rani Pink' }, stock: 8 },
        ],
      },
      {
        slug: 'chettinad-cotton-saree',
        category: 'cotton-sarees',
        name: t('Chettinad Cotton Saree', 'செட்டிநாடு பருத்திப் புடவை', 'ചെട്ടിനാട് കോട്ടൺ സാരി'),
        description: t(
          'Breathable handloom cotton in traditional Chettinad checks — perfect for everyday wear.',
          'பாரம்பரிய செட்டிநாடு கட்டங்களுடன் காற்றோட்டமான கைத்தறிப் பருத்தி — தினசரி உடைக்கு ஏற்றது.',
          'പരമ്പരാഗത ചെട്ടിനാട് ചെക്കുകളുള്ള വായുസഞ്ചാരമുള്ള കൈത്തറി കോട്ടൺ — ദിവസേനയുള്ള ഉപയോഗത്തിന് അനുയോജ്യം.',
        ),
        price: 189900,
        variants: [
          { sku: 'KS-CCS-IND', options: { colour: 'Indigo' }, stock: 14 },
          { sku: 'KS-CCS-OCH', options: { colour: 'Ochre' }, stock: 2 },
        ],
      },
      {
        slug: 'kerala-kasavu-set-saree',
        category: 'cotton-sarees',
        name: t('Kerala Kasavu Set Saree', 'கேரள கசவு செட் புடவை', 'കേരള കസവ് സെറ്റ് സാരി'),
        description: t(
          'Off-white handloom cotton with a golden kasavu border — a classic for Onam and Vishu.',
          'தங்க கசவு பார்டருடன் வெள்ளை கைத்தறிப் பருத்தி — ஓணம் மற்றும் விஷுவுக்கான கிளாசிக்.',
          'സ്വർണ്ണ കസവ് ബോർഡറുള്ള ഓഫ്-വൈറ്റ് കൈത്തറി കോട്ടൺ — ഓണത്തിനും വിഷുവിനും ഒരു ക്ലാസിക്.',
        ),
        price: 249900,
        flags: { featured: true },
        variants: [{ sku: 'KS-KKS-OWH', options: { colour: 'Off-white' }, stock: 12 }],
      },
      {
        slug: 'mens-cotton-kurta',
        category: 'kurtas',
        name: t("Men's Cotton Kurta", 'ஆண்கள் பருத்தி குர்தா', 'പുരുഷന്മാരുടെ കോട്ടൺ കുർത്ത'),
        description: t(
          'Soft cotton kurta with a mandarin collar and wooden buttons.',
          'மாண்டரின் காலர் மற்றும் மரப் பொத்தான்களுடன் மென்மையான பருத்தி குர்தா.',
          'മാൻഡറിൻ കോളറും മരബട്ടണുകളുമുള്ള മൃദുവായ കോട്ടൺ കുർത്ത.',
        ),
        price: 129900,
        variants: ['S', 'M', 'L', 'XL'].map((size, i) => ({
          sku: `KS-MCK-WHT-${size}`,
          options: { size, colour: 'White' },
          stock: [5, 12, 9, 4][i],
        })),
      },
      {
        slug: 'womens-anarkali-kurta',
        category: 'kurtas',
        name: t("Women's Anarkali Kurta", 'பெண்கள் அனார்கலி குர்தா', 'സ്ത്രീകളുടെ അനാർക്കലി കുർത്ത'),
        description: t(
          'Flared anarkali in block-printed cotton with three-quarter sleeves.',
          'முக்கால் கைகளுடன் பிளாக்-பிரிண்ட் பருத்தியில் விரிந்த அனார்கலி.',
          'മുക്കാൽ കൈകളുള്ള ബ്ലോക്ക്-പ്രിന്റഡ് കോട്ടണിലുള്ള വിടർന്ന അനാർക്കലി.',
        ),
        price: 219900,
        flags: { new: true },
        variants: ['S', 'M', 'L'].map((size, i) => ({
          sku: `KS-WAK-TEA-${size}`,
          options: { size, colour: 'Teal' },
          stock: [3, 7, 6][i],
        })),
      },
      {
        slug: 'cotton-veshti-zari-border',
        category: 'veshtis',
        name: t('Pure Cotton Veshti — Zari Border', 'தூய பருத்தி வேட்டி — ஜரி பார்டர்', 'ശുദ്ധ കോട്ടൺ മുണ്ട് — സരി ബോർഡർ'),
        description: t(
          'Crisp white cotton veshti with a fine gold zari border.',
          'மெல்லிய தங்க ஜரி பார்டருடன் மொறுமொறுப்பான வெள்ளை பருத்தி வேட்டி.',
          'നേർത്ത സ്വർണ്ണ സരി ബോർഡറുള്ള വെള്ള കോട്ടൺ മുണ്ട്.',
        ),
        price: 89900,
        variants: [
          { sku: 'KS-CVZ-2M', options: { length: '2 m' }, stock: 25 },
          { sku: 'KS-CVZ-4M', options: { length: '4 m' }, stock: 15, price: 149900 },
        ],
      },
      {
        slug: 'silk-dhoti-angavastram-set',
        category: 'veshtis',
        name: t('Silk Dhoti & Angavastram Set', 'பட்டு வேட்டி & அங்கவஸ்திரம் செட்', 'പട്ട് മുണ്ട് & മേൽമുണ്ട് സെറ്റ്'),
        description: t(
          'Matching pure silk dhoti and angavastram for weddings and temple visits.',
          'திருமணங்கள் மற்றும் கோயில் வழிபாட்டுக்கு பொருத்தமான தூய பட்டு வேட்டி மற்றும் அங்கவஸ்திரம்.',
          'വിവാഹങ്ങൾക്കും ക്ഷേത്രദർശനത്തിനും ചേരുന്ന ശുദ്ധ പട്ട് മുണ്ടും മേൽമുണ്ടും.',
        ),
        price: 349900,
        flags: { featured: true },
        variants: [{ sku: 'KS-SDA-CRM', options: { colour: 'Cream' }, stock: 5 }],
      },
    ],
    coupons: [
      {
        code: 'FESTIVE10',
        description: t('10% off orders above ₹3,000 (max ₹1,000)', '₹3,000க்கு மேல் ஆர்டர்களுக்கு 10% தள்ளுபடி (அதிகபட்சம் ₹1,000)', '₹3,000-ന് മുകളിലുള്ള ഓർഡറുകൾക്ക് 10% കിഴിവ് (പരമാവധി ₹1,000)'),
        type: 'percent',
        value: 10,
        minOrder: 300000,
        maxDiscount: 100000,
        isPublic: true,
      },
    ],
    banners: [
      {
        title: t('The Wedding Silk Edit', 'திருமணப் பட்டுத் தொகுப்பு', 'വിവാഹ പട്ടുശേഖരം'),
        subtitle: t('Handwoven in Kanchipuram, delivered across India', 'காஞ்சிபுரத்தில் கைத்தறியில் நெய்யப்பட்டு, இந்தியா முழுவதும் டெலிவரி', 'കാഞ്ചീപുരത്ത് കൈത്തറിയിൽ നെയ്തത്, ഇന്ത്യയിലുടനീളം ഡെലിവറി'),
        linkUrl: '/products?category=silk-sarees',
      },
    ],
  },

  'thottam-fresh': {
    categories: [
      { slug: 'vegetables-fruits', name: t('Vegetables & Fruits', 'காய்கறிகள் & பழங்கள்', 'പച്ചക്കറികളും പഴങ്ങളും') },
      { slug: 'rice-grains', name: t('Rice & Grains', 'அரிசி & தானியங்கள்', 'അരിയും ധാന്യങ്ങളും') },
      { slug: 'spices', name: t('Spices', 'மசாலாப் பொருட்கள்', 'സുഗന്ധവ്യഞ്ജനങ്ങൾ') },
      { slug: 'oils-ghee', name: t('Oils & Ghee', 'எண்ணெய் & நெய்', 'എണ്ണയും നെയ്യും') },
      { slug: 'snacks', name: t('Snacks', 'சிற்றுண்டிகள்', 'ലഘുഭക്ഷണങ്ങൾ') },
    ],
    products: [
      {
        slug: 'kerala-matta-rice',
        category: 'rice-grains',
        name: t('Kerala Matta Rice', 'கேரள மட்டா அரிசி', 'കേരള മട്ട അരി'),
        description: t('Parboiled red rice from Palakkad — hearty, nutty and filling.', 'பாலக்காட்டிலிருந்து புழுங்கல் சிவப்பு அரிசி — சத்தானது, சுவையானது.', 'പാലക്കാട്ടുനിന്നുള്ള പുഴുങ്ങിയ ചുവന്ന അരി — പോഷകസമൃദ്ധവും രുചികരവും.'),
        price: 8900,
        flags: { featured: true },
        variants: [
          { sku: 'TF-KMR-1KG', options: { weight: '1 kg' }, stock: 80 },
          { sku: 'TF-KMR-5KG', options: { weight: '5 kg' }, stock: 30, price: 42000 },
        ],
      },
      {
        slug: 'ponni-raw-rice',
        category: 'rice-grains',
        name: t('Ponni Raw Rice', 'பொன்னி பச்சரிசி', 'പൊന്നി പച്ചരി'),
        description: t('Aged Ponni rice for soft, everyday meals.', 'மென்மையான தினசரி உணவுக்கு பழைய பொன்னி அரிசி.', 'മൃദുവായ ദൈനംദിന ഭക്ഷണത്തിന് പഴകിയ പൊന്നി അരി.'),
        price: 7200,
        variants: [
          { sku: 'TF-PRR-1KG', options: { weight: '1 kg' }, stock: 60 },
          { sku: 'TF-PRR-5KG', options: { weight: '5 kg' }, stock: 4, price: 34500 },
        ],
      },
      {
        slug: 'wayanad-black-pepper',
        category: 'spices',
        name: t('Wayanad Black Pepper', 'வயநாடு கருமிளகு', 'വയനാട് കുരുമുളക്'),
        description: t('Bold, aromatic whole pepper sourced from Wayanad farms.', 'வயநாடு பண்ணைகளிலிருந்து வாசனையான முழு மிளகு.', 'വയനാട്ടിലെ കൃഷിയിടങ്ങളിൽ നിന്നുള്ള സുഗന്ധമുള്ള മുഴു കുരുമുളക്.'),
        price: 12000,
        compareAt: 14000,
        flags: { featured: true, sale: true },
        variants: [
          { sku: 'TF-WBP-100G', options: { weight: '100 g' }, stock: 40 },
          { sku: 'TF-WBP-250G', options: { weight: '250 g' }, stock: 20, price: 28000 },
        ],
      },
      {
        slug: 'green-cardamom',
        category: 'spices',
        name: t('Green Cardamom', 'பச்சை ஏலக்காய்', 'പച്ച ഏലം'),
        description: t('Plump Idukki cardamom pods with intense aroma.', 'தீவிர வாசனையுடன் கூடிய இடுக்கி ஏலக்காய்.', 'തീവ്രമായ സുഗന്ധമുള്ള ഇടുക്കി ഏലക്കായ.'),
        price: 18000,
        flags: { new: true },
        variants: [
          { sku: 'TF-GCD-50G', options: { weight: '50 g' }, stock: 25 },
          { sku: 'TF-GCD-100G', options: { weight: '100 g' }, stock: 3, price: 34000 },
        ],
      },
      {
        slug: 'cold-pressed-coconut-oil',
        category: 'oils-ghee',
        name: t('Cold-pressed Coconut Oil', 'செக்கு தேங்காய் எண்ணெய்', 'ഉരുക്കു വെളിച്ചെണ്ണ'),
        description: t('Wood-pressed from sun-dried copra. Ideal for cooking and hair care.', 'வெயிலில் உலர்த்திய கொப்பரையிலிருந்து செக்கில் ஆட்டியது.', 'വെയിലിൽ ഉണക്കിയ കൊപ്രയിൽ നിന്ന് മരച്ചക്കിൽ ആട്ടിയെടുത്തത്.'),
        price: 21000,
        flags: { featured: true },
        variants: [
          { sku: 'TF-CCO-500ML', options: { volume: '500 ml' }, stock: 35 },
          { sku: 'TF-CCO-1L', options: { volume: '1 L' }, stock: 20, price: 39900 },
        ],
      },
      {
        slug: 'nendran-banana-chips',
        category: 'snacks',
        name: t('Nendran Banana Chips', 'நேந்திரன் வாழைக்காய் சிப்ஸ்', 'നേന്ത്രക്കായ ചിപ്സ്'),
        description: t('Thin, crisp chips fried in pure coconut oil.', 'தூய தேங்காய் எண்ணெயில் பொரித்த மெல்லிய சிப்ஸ்.', 'ശുദ്ധ വെളിച്ചെണ്ണയിൽ വറുത്ത നേർത്ത ചിപ്സ്.'),
        price: 9000,
        flags: { new: true },
        variants: [
          { sku: 'TF-NBC-200G', options: { weight: '200 g' }, stock: 50 },
          { sku: 'TF-NBC-500G', options: { weight: '500 g' }, stock: 18, price: 21000 },
        ],
      },
      {
        slug: 'fresh-nendran-banana',
        category: 'vegetables-fruits',
        name: t('Fresh Nendran Banana', 'புதிய நேந்திரன் வாழைப்பழம்', 'പുതിയ നേന്ത്രപ്പഴം'),
        description: t('Ripe Nendran bananas, harvested this week.', 'இந்த வாரம் அறுவடை செய்த பழுத்த நேந்திரன் வாழைப்பழங்கள்.', 'ഈ ആഴ്ച വിളവെടുത്ത പഴുത്ത നേന്ത്രപ്പഴം.'),
        price: 7000,
        variants: [{ sku: 'TF-FNB-1KG', options: { weight: '1 kg' }, stock: 45 }],
      },
      {
        slug: 'kudampuli-malabar-tamarind',
        category: 'spices',
        name: t('Kudampuli (Malabar Tamarind)', 'குடம்புளி', 'കുടംപുളി'),
        description: t('Smoked Malabar tamarind — the secret of Kerala fish curry.', 'புகைத்த குடம்புளி — கேரள மீன் குழம்பின் ரகசியம்.', 'പുകച്ച കുടംപുളി — കേരള മീൻകറിയുടെ രഹസ്യം.'),
        price: 14000,
        variants: [{ sku: 'TF-KMT-250G', options: { weight: '250 g' }, stock: 22 }],
      },
    ],
    coupons: [
      {
        code: 'FRESH50',
        description: t('₹50 off orders above ₹499', '₹499க்கு மேல் ஆர்டர்களுக்கு ₹50 தள்ளுபடி', '₹499-ന് മുകളിലുള്ള ഓർഡറുകൾക്ക് ₹50 കിഴിവ്'),
        type: 'flat',
        value: 5000,
        minOrder: 49900,
        isPublic: true,
      },
      {
        code: 'WELCOME100',
        description: t('₹100 off your first order above ₹999', '₹999க்கு மேல் முதல் ஆர்டருக்கு ₹100 தள்ளுபடி', '₹999-ന് മുകളിലുള്ള ആദ്യ ഓർഡറിന് ₹100 കിഴിവ്'),
        type: 'flat',
        value: 10000,
        minOrder: 99900,
        isPublic: false,
      },
    ],
    banners: [
      {
        title: t('Fresh from Kerala farms', 'கேரளப் பண்ணைகளிலிருந்து புதியவை', 'കേരളത്തിലെ കൃഷിയിടങ്ങളിൽ നിന്ന് പുതുമയോടെ'),
        subtitle: t('Same-day delivery in Kochi', 'கொச்சியில் அதே நாள் டெலிவரி', 'കൊച്ചിയിൽ അതേ ദിവസം ഡെലിവറി'),
        linkUrl: '/products?category=vegetables-fruits',
      },
    ],
  },
};
