// Generated from supabase/seed.json ? edit the JSON and run tools/build_seed.py
export const SEED = {
  "settings": {
    "id": 1,
    "phone": "0559784153",
    "whatsapp": "213559784153",
    "is_open": true,
    "is_on_call": false,
    "delivery_home_enabled": true,
    "hours_ar": "السبت – الخميس: 08:00 – 22:00\nالجمعة: 14:00 – 22:00",
    "hours_fr": "Samedi – Jeudi : 08h00 – 22h00\nVendredi : 14h00 – 22h00",
    "on_call_note_ar": "خارج أوقات العمل، تواصلوا معنا عبر واتساب لمعرفة الصيدلية المناوبة.",
    "on_call_note_fr": "En dehors des heures d'ouverture, contactez-nous sur WhatsApp pour connaître la pharmacie de garde.",
    "delivery_fee_pickup": 0,
    "delivery_fee_local": 400,
    "delivery_fee_wilaya": 800,
    "payment_cod": true,
    "payment_baridimob": true,
    "payment_cib": false,
    "payment_ccp": false,
    "payment_details_ar": "بعد تأكيد الطلب، يتم تزويدكم بمعلومات الحساب البريدي/البنكي عبر واتساب. أرسلوا صورة وصل الدفع مع رقم الطلب لتأكيده.",
    "payment_details_fr": "Après confirmation de la commande, les coordonnées du compte postal/bancaire vous sont communiquées sur WhatsApp. Envoyez le reçu avec votre numéro de commande pour la confirmer."
  },
  "categories": [
    {
      "id": "health",
      "name_ar": "المنتجات الصحية",
      "name_fr": "Parapharmacie",
      "desc_ar": "عناية يومية، نظافة شخصية، ومستلزمات الإسعافات الأولية.",
      "desc_fr": "Hygiène quotidienne, soins personnels et premiers secours.",
      "icon": "heart-pulse",
      "sort_order": 1,
      "is_active": true
    },
    {
      "id": "dermo",
      "name_ar": "المنتجات التجميلية",
      "name_fr": "Dermo-Cosmétiques",
      "desc_ar": "كريمات مرطبة، واقيات شمس، وعناية بالبشرة والشعر.",
      "desc_fr": "Crèmes hydratantes, solaires et soins de la peau et des cheveux.",
      "icon": "sparkles",
      "sort_order": 2,
      "is_active": true
    },
    {
      "id": "supplements",
      "name_ar": "المكملات الغذائية",
      "name_fr": "Compléments alimentaires",
      "desc_ar": "فيتامينات ومعادن لدعم روتينك اليومي.",
      "desc_fr": "Vitamines et minéraux pour votre routine quotidienne.",
      "icon": "pill",
      "sort_order": 3,
      "is_active": true
    },
    {
      "id": "equipment",
      "name_ar": "المستلزمات الطبية",
      "name_fr": "Matériel médical",
      "desc_ar": "أجهزة قياس ومستلزمات منزلية موثوقة.",
      "desc_fr": "Appareils de mesure et équipements pour la maison.",
      "icon": "activity",
      "sort_order": 4,
      "is_active": true
    }
  ],
  "products": [
    {
      "id": "gel-lavant-doux",
      "category_id": "health",
      "name_ar": "جل غسول لطيف للبشرة",
      "name_fr": "Gel lavant doux",
      "short_desc_ar": "تنظيف يومي لطيف للبشرة الحساسة",
      "short_desc_fr": "Nettoyage quotidien doux pour peaux sensibles",
      "description_ar": "جل غسول يومي بتركيبة لطيفة بدون صابون، ينظف البشرة بلطف ويحافظ على راحتها. مناسب للاستعمال اليومي للوجه والجسم.",
      "description_fr": "Gel lavant sans savon à la formule douce, nettoie délicatement la peau et respecte son confort. Convient à un usage quotidien visage et corps.",
      "brand": "DermoCare",
      "size": "200 مل",
      "price": 950,
      "old_price": null,
      "stock": 24,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "gel",
        "nettoyant",
        "hygiène",
        "peau sensible"
      ],
      "image_url": "assets/products/gel-lavant.svg",
      "usage_ar": "يُوضع على بشرة مبللة، يُدلك بلطف ثم يُشطف بالماء الفاتر.",
      "usage_fr": "Appliquer sur peau mouillée, masser doucement puis rincer à l'eau tiède.",
      "sort_order": 1
    },
    {
      "id": "serum-physiologique",
      "category_id": "health",
      "name_ar": "محلول ملحي معقم – 20 أنبوبة",
      "name_fr": "Sérum physiologique – 20 unidoses",
      "short_desc_ar": "نظافة لطيفة للأنف والعيون والوجه",
      "short_desc_fr": "Hygiène douce du nez, des yeux et du visage",
      "description_ar": "محلول ملحي معقم بتركيبة متساوية التوتر، يُستخدم للنظافة اليومية اللطيفة للأنف والعيون والوجه لدى الأطفال والكبار.",
      "description_fr": "Sérum physiologique stérile isotonique, pour l'hygiène quotidienne douce du nez, des yeux et du visage chez l'enfant et l'adulte.",
      "brand": "Pharmalab",
      "size": "20 × 5 مل",
      "price": 650,
      "old_price": null,
      "stock": 40,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "sérum",
        "physiologique",
        "hygiène",
        "bébé",
        "new"
      ],
      "image_url": "assets/products/serum-physiologique.svg",
      "usage_ar": "يُستخدم حسب الحاجة، أنبوبة واحدة لكل استعمال ثم تُرمى.",
      "usage_fr": "Utiliser selon le besoin, une unidose par usage puis la jeter.",
      "sort_order": 2
    },
    {
      "id": "pansements-impermeables",
      "category_id": "health",
      "name_ar": "ضمادات لاصقة مقاومة للماء – 40 قطعة",
      "name_fr": "Pansements imperméables – 40 pièces",
      "short_desc_ar": "حماية عملية للجروح الصغيرة والخدوش",
      "short_desc_fr": "Protection pratique des petites plaies et éraflures",
      "description_ar": "ضمادات لاصقة مقاومة للماء بلاصق قوي ووسادة ماصة، مناسبة للجروح الصغيرة والخدوش اليومية. بأحجام متنوعة تناسب مختلف أفراد العائلة.",
      "description_fr": "Pansements imperméables avec adhésif résistant et compresse absorbante, adaptés aux petites plaies et éraflures du quotidien. Formats variés pour toute la famille.",
      "brand": "MediProtect",
      "size": "40 قطعة",
      "price": 450,
      "old_price": null,
      "stock": 60,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "pansements",
        "premiers secours",
        "soins"
      ],
      "image_url": "assets/products/pansements-impermeables.svg",
      "usage_ar": "تُنظف المنطقة جيدًا قبل وضع الضمادة، وتُغيَّر يوميًا أو عند البلل.",
      "usage_fr": "Nettoyer la zone avant de poser le pansement, à changer chaque jour ou si humide.",
      "sort_order": 3
    },
    {
      "id": "gel-hydroalcoolique",
      "category_id": "health",
      "name_ar": "جل معقم لليدين 70% – 100 مل",
      "name_fr": "Gel hydroalcoolique 70% – 100 ml",
      "short_desc_ar": "تنظيف سريع لليدين دون ماء",
      "short_desc_fr": "Nettoyage rapide des mains sans eau",
      "description_ar": "جل مطهر لليدين بتركيبة 70% كحول مع الجلسرين، لتنظيف اليدين بسرعة عند عدم توفر الماء. علبة عملية بحجم صغير تناسب الحقيبة والسيارة.",
      "description_fr": "Gel désinfectant pour les mains à 70% d'alcool enrichi en glycérine, pour un nettoyage rapide sans eau. Format pratique à emporter.",
      "brand": "MediProtect",
      "size": "100 مل",
      "price": 350,
      "old_price": null,
      "stock": 35,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "gel",
        "hydroalcoolique",
        "mains",
        "hygiène"
      ],
      "image_url": "assets/products/gel-hydroalcoolique.svg",
      "usage_ar": "يُفرك كمية صغيرة على اليدين الجافتين حتى يجف تمامًا. للاستعمال الخارجي فقط.",
      "usage_fr": "Frotter une petite quantité sur mains sèches jusqu'à évaporation. Usage externe uniquement.",
      "sort_order": 4
    },
    {
      "id": "trousse-premiers-secours",
      "category_id": "health",
      "name_ar": "حقيبة إسعافات أولية منزلية",
      "name_fr": "Trousse de premiers secours",
      "short_desc_ar": "مستلزمات أساسية جاهزة للاستعمال المنزلي",
      "short_desc_fr": "L'essentiel pour les petits accidents du quotidien",
      "description_ar": "حقيبة منظمة تضم مجموعة مختارة من الضمادات والشاش والمطهرات وأشرطة لاصقة للتعامل مع الإصابات البسيطة في المنزل أو السيارة. المحتويات قد تختلف قليلًا حسب الدفعة.",
      "description_fr": "Trousse organisée comprenant pansements, compresses, antiseptiques et sparadraps pour les petits accidents à la maison ou en voiture. Le contenu peut légèrement varier selon le lot.",
      "brand": "MediProtect",
      "size": "32 قطعة",
      "price": 2200,
      "old_price": 2600,
      "stock": 8,
      "is_active": true,
      "is_featured": true,
      "badge_ar": "عرض",
      "badge_fr": "Promo",
      "tags": [
        "trousse",
        "premiers secours",
        "urgence",
        "maison"
      ],
      "image_url": "assets/products/trousse-premiers-secours.svg",
      "usage_ar": "يُنصح بمراجعة المحتويات واستبدال المستهلك منها دوريًا.",
      "usage_fr": "Vérifier régulièrement le contenu et remplacer les produits périmés.",
      "sort_order": 5
    },
    {
      "id": "creme-hydratante",
      "category_id": "dermo",
      "name_ar": "كريم مرطب يومي للبشرة الجافة – 200 مل",
      "name_fr": "Crème hydratante quotidienne – 200 ml",
      "short_desc_ar": "ترطيب يدوم 24 ساعة بتركيبة غنية",
      "short_desc_fr": "Hydratation 24 h, formule riche et non grasse",
      "description_ar": "كريم مرطب غني بالسيراميد والجلسرين يساعد على ترطيب البشرة الجافة وحمايتها من الجفاف اليومي. قوام غير دهني سريع الامتصاص وخالٍ من العطور.",
      "description_fr": "Crème hydratante enrichie en céramides et glycérine qui hydrate la peau sèche et la protège de la déshydratation quotidienne. Texture non grasse, absorption rapide, sans parfum.",
      "brand": "DermoCare",
      "size": "200 مل",
      "price": 2100,
      "old_price": null,
      "stock": 18,
      "is_active": true,
      "is_featured": true,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "crème",
        "hydratante",
        "visage",
        "peau sèche",
        "sans parfum"
      ],
      "image_url": "assets/products/creme-hydratante.svg",
      "usage_ar": "يُوضع صباحًا و/أو مساءً على بشرة نظيفة وجافة مع تدليك لطيف.",
      "usage_fr": "Appliquer matin et/ou soir sur une peau propre et sèche avec un massage léger.",
      "sort_order": 6
    },
    {
      "id": "fluide-solaire-spf50",
      "category_id": "dermo",
      "name_ar": "واقي شمسي خفيف SPF 50+ – 50 مل",
      "name_fr": "Fluide solaire SPF 50+ – 50 ml",
      "short_desc_ar": "حماية عالية من الشمس بملمس خفيف",
      "short_desc_fr": "Haute protection solaire, toucher léger",
      "description_ar": "واقي شمسي واسع الطيف بمعامل حماية SPF 50+، بتركيبة خفيفة غير لزجة ومقاومة للماء. مناسب للوجه والاستعمال اليومي للبالغين.",
      "description_fr": "Fluide solaire à large spectre SPF 50+, texture légère non collante et résistante à l'eau. Adapté au visage pour un usage quotidien chez l'adulte.",
      "brand": "SunSafe",
      "size": "50 مل",
      "price": 2400,
      "old_price": 2900,
      "stock": 15,
      "is_active": true,
      "is_featured": true,
      "badge_ar": "عرض",
      "badge_fr": "Promo",
      "tags": [
        "solaire",
        "spf50",
        "visage",
        "protection",
        "été",
        "new"
      ],
      "image_url": "assets/products/fluide-solaire-spf50.svg",
      "usage_ar": "يُوضع بسخاء قبل التعرض للشمس بربع ساعة، ويُعاد تطبيقه كل ساعتين وعند السباحة.",
      "usage_fr": "Appliquer généreusement 15 minutes avant l'exposition, renouveler toutes les 2 heures et après la baignade.",
      "sort_order": 7
    },
    {
      "id": "gel-nettoyant-purifiant",
      "category_id": "dermo",
      "name_ar": "جل منظف للبشرة الدهنية – 200 مل",
      "name_fr": "Gel nettoyant purifiant – 200 ml",
      "short_desc_ar": "تنظيف عميق للبشرة المختلطة إلى الدهنية",
      "short_desc_fr": "Nettoyage profond pour peaux mixtes à grasses",
      "description_ar": "جل منظف يومي بتركيبة منعشة تساعد على إزالة الشوائب والزيوت الزائدة دون جفاف مفرط. يناسب البشرة المختلطة إلى الدهنية.",
      "description_fr": "Gel nettoyant quotidien à la formule fraîche qui élimine impuretés et excès de sébum sans dessécher. Convient aux peaux mixtes à grasses.",
      "brand": "DermoCare",
      "size": "200 مل",
      "price": 1250,
      "old_price": null,
      "stock": 22,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "gel",
        "nettoyant",
        "purifiant",
        "peau grasse",
        "visage"
      ],
      "image_url": "assets/products/gel-nettoyant-purifiant.svg",
      "usage_ar": "يُستخدم صباحًا ومساءً على بشرة مبللة، ثم يُشطف جيدًا.",
      "usage_fr": "Utiliser matin et soir sur peau mouillée, puis rincer abondamment.",
      "sort_order": 8
    },
    {
      "id": "creme-mains",
      "category_id": "dermo",
      "name_ar": "كريم مغذي لليدين والأظافر – 75 مل",
      "name_fr": "Crème mains nourrissante – 75 ml",
      "short_desc_ar": "ترطيب سريع لليدين الجافتين",
      "short_desc_fr": "Hydratation rapide des mains sèches",
      "description_ar": "كريم غني بزبدة الشيا وفيتامين E لترطيب بشرة اليدين والأظافر، بقوام سريع الامتصاص غير دهني. مناسب للاستعمال المتكرر خلال اليوم.",
      "description_fr": "Crème enrichie en beurre de karité et vitamine E pour hydrater les mains et les ongles. Texture à absorption rapide, non grasse, pour un usage fréquent.",
      "brand": "DermoCare",
      "size": "75 مل",
      "price": 700,
      "old_price": null,
      "stock": 30,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "crème",
        "mains",
        "ongles",
        "karité",
        "hydratation"
      ],
      "image_url": "assets/products/creme-mains.svg",
      "usage_ar": "يُدلك على اليدين عند الحاجة، مع التركيز على الأظافر والجلد المحيط بها.",
      "usage_fr": "Masser sur les mains selon le besoin, en insistant sur les ongles et les cuticules.",
      "sort_order": 9
    },
    {
      "id": "huile-capillaire",
      "category_id": "dermo",
      "name_ar": "زيت مغذي للشعر – 100 مل",
      "name_fr": "Huile nourrissante cheveux – 100 ml",
      "short_desc_ar": "تركيبة زيتية للعناية بالشعر الجاف والمتقصف",
      "short_desc_fr": "Soin huileux pour cheveux secs et pointes abîmées",
      "description_ar": "مزيج من الزيوت النباتية المغذية (الأرغان والجوجوبا) للعناية بالشعر الجاف والمتقصف، يمنح الشعر مظهرًا أكثر لمعانًا وسهولة في التصفيف.",
      "description_fr": "Mélange d'huiles végétales nourrissantes (argan et jojoba) pour prendre soin des cheveux secs et des pointes abîmées. Apporte brillance et facilité de coiffage.",
      "brand": "Naturel Care",
      "size": "100 مل",
      "price": 1600,
      "old_price": null,
      "stock": 14,
      "is_active": true,
      "is_featured": true,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "huile",
        "cheveux",
        "argan",
        "jojoba",
        "brillance"
      ],
      "image_url": "assets/products/huile-capillaire.svg",
      "usage_ar": "تُوضع بضع قطرات على أطراف الشعر الرطب أو الجاف، مع تجنب فروة الرأس الدهنية.",
      "usage_fr": "Déposer quelques gouttes sur les pointes humides ou sèches, en évitant le cuir chevelu gras.",
      "sort_order": 10
    },
    {
      "id": "vitamine-c-1000",
      "category_id": "supplements",
      "name_ar": "فيتامين C 1000 مغ – 20 قرص فوار",
      "name_fr": "Vitamine C 1000 mg – 20 comprimés effervescents",
      "short_desc_ar": "مكمل غذائي بفيتامين C بنكهة البرتقال",
      "short_desc_fr": "Complément de vitamine C goût orange",
      "description_ar": "مكمل غذائي يحتوي على فيتامين C بتركيبة فوارة سهلة الذوبان بنكهة البرتقال، للمساعدة على تغطية الاحتياجات اليومية. لا يُستخدم كبديل عن نظام غذائي متوازن.",
      "description_fr": "Complément alimentaire à base de vitamine C effervescente, facile à diluer, au goût d'orange, pour compléter les besoins quotidiens. Ne remplace pas une alimentation variée et équilibrée.",
      "brand": "VitaLine",
      "size": "20 قرص",
      "price": 850,
      "old_price": null,
      "stock": 30,
      "is_active": true,
      "is_featured": true,
      "badge_ar": "الأكثر طلبًا",
      "badge_fr": "Best-seller",
      "tags": [
        "vitamine c",
        "vitamine",
        "immunité",
        "effervescent",
        "orange"
      ],
      "image_url": "assets/products/vitamine-c-1000.svg",
      "usage_ar": "قرص واحد يوميًا مذاب في كوب ماء، أو حسب إرشادات الصيدلي.",
      "usage_fr": "Un comprimé par jour dissous dans un verre d'eau, ou selon les conseils du pharmacien.",
      "sort_order": 11
    },
    {
      "id": "vitamine-d3",
      "category_id": "supplements",
      "name_ar": "فيتامين D3 1000 وحدة – 60 كبسولة",
      "name_fr": "Vitamine D3 1000 UI – 60 capsules",
      "short_desc_ar": "مكمل غذائي لفيتامين D3",
      "short_desc_fr": "Complément alimentaire de vitamine D3",
      "description_ar": "مكمل غذائي يوفر فيتامين D3 بجرعة 1000 وحدة دولية في كل كبسولة، ضمن روتين يومي متوازن. يُستشار الصيدلي قبل الاستعمال لدى الأطفال والحوامل.",
      "description_fr": "Complément alimentaire apportant 1000 UI de vitamine D3 par capsule, dans le cadre d'une routine équilibrée. Demander conseil au pharmacien avant utilisation chez l'enfant et la femme enceinte.",
      "brand": "VitaLine",
      "size": "60 كبسولة",
      "price": 1300,
      "old_price": null,
      "stock": 26,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "vitamine d3",
        "vitamine",
        "os",
        "soleil",
        "new"
      ],
      "image_url": "assets/products/vitamine-d3.svg",
      "usage_ar": "كبسولة واحدة يوميًا مع وجبة، أو حسب توصية الصيدلي.",
      "usage_fr": "Une capsule par jour avec un repas, ou selon les conseils du pharmacien.",
      "sort_order": 12
    },
    {
      "id": "magnesium-b6",
      "category_id": "supplements",
      "name_ar": "مغنيزيوم + فيتامين B6 – 60 كبسولة",
      "name_fr": "Magnésium + Vitamine B6 – 60 gélules",
      "short_desc_ar": "مكمل غذائي للمغنيزيوم وفيتامين B6",
      "short_desc_fr": "Complément de magnésium et vitamine B6",
      "description_ar": "تركيبة تجمع المغنيزيوم مع فيتامين B6 في كبسولات سهلة البلع، للمساعدة على إكمال الروتين الغذائي اليومي خاصة خلال فترات النشاط والتعب العادي.",
      "description_fr": "Formule associant magnésium et vitamine B6 en gélules faciles à avaler, pour compléter la routine quotidienne notamment en période d'activité et de fatigue passagère.",
      "brand": "VitaLine",
      "size": "60 كبسولة",
      "price": 1750,
      "old_price": null,
      "stock": 20,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "magnésium",
        "b6",
        "vitamine",
        "minéraux",
        "fatigue"
      ],
      "image_url": "assets/products/magnesium-b6.svg",
      "usage_ar": "كبسولتان يوميًا مع كوب ماء، يُفضّل مع الوجبات.",
      "usage_fr": "Deux gélules par jour avec un verre d'eau, de préférence au cours des repas.",
      "sort_order": 13
    },
    {
      "id": "fer-acide-folique",
      "category_id": "supplements",
      "name_ar": "حديد + حمض الفوليك – 30 كبسولة",
      "name_fr": "Fer + Acide folique – 30 gélules",
      "short_desc_ar": "مكمل غذائي للحديد وحمض الفوليك",
      "short_desc_fr": "Complément de fer et d'acide folique",
      "description_ar": "مكمل غذائي يحتوي على الحديد وحمض الفوليك وفيتامين C للمساعدة على امتصاص أفضل. يُنصح باستشارة الصيدلي أو الطبيب قبل الاستعمال، خاصة لدى الحوامل.",
      "description_fr": "Complément associant fer, acide folique et vitamine C pour favoriser l'absorption. Demander l'avis du pharmacien ou du médecin avant utilisation, en particulier pendant la grossesse.",
      "brand": "VitaLine",
      "size": "30 كبسولة",
      "price": 1100,
      "old_price": null,
      "stock": 18,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "fer",
        "acide folique",
        "vitamine",
        "minéraux"
      ],
      "image_url": "assets/products/fer-acide-folique.svg",
      "usage_ar": "كبسولة واحدة يوميًا مع وجبة، مع تجنب تناوله مع الشاي أو القهوة.",
      "usage_fr": "Une gélule par jour avec un repas, à distance du thé et du café.",
      "sort_order": 14
    },
    {
      "id": "omega-3",
      "category_id": "supplements",
      "name_ar": "أوميغا 3 1000 مغ – 60 كبسولة",
      "name_fr": "Oméga 3 1000 mg – 60 capsules",
      "short_desc_ar": "أحماض دهنية أساسية عالية التركيز",
      "short_desc_fr": "Acides gras essentiels à haute concentration",
      "description_ar": "مكمل غذائي غني بأحماض أوميغا 3 الدهنية (EPA و DHA) عالية النقاء، للمساعدة على إكمال الروتين الغذائي اليومي. علبة محكمة لحماية الكبسولات من الأكسدة.",
      "description_fr": "Complément riche en acides gras oméga 3 (EPA et DHA) de haute pureté, pour compléter l'alimentation quotidienne. Flacon hermétique protégeant les capsules de l'oxydation.",
      "brand": "VitaLine",
      "size": "60 كبسولة",
      "price": 2300,
      "old_price": 2700,
      "stock": 12,
      "is_active": true,
      "is_featured": false,
      "badge_ar": "عرض",
      "badge_fr": "Promo",
      "tags": [
        "oméga 3",
        "epa",
        "dha",
        "acides gras",
        "coeur"
      ],
      "image_url": "assets/products/omega-3.svg",
      "usage_ar": "كبسولة إلى كبسولتين يوميًا مع وجبة، أو حسب إرشادات الصيدلي.",
      "usage_fr": "Une à deux capsules par jour avec un repas, ou selon les conseils du pharmacien.",
      "sort_order": 15
    },
    {
      "id": "tensiometre-electronique",
      "category_id": "equipment",
      "name_ar": "جهاز قياس ضغط الدم الرقمي",
      "name_fr": "Tensiomètre électronique au bras",
      "short_desc_ar": "قراءة سريعة للضغط والنبض في المنزل",
      "short_desc_fr": "Lecture rapide de la tension et du pouls à domicile",
      "description_ar": "جهاز رقمي لقياس ضغط الدم عبر الذراع مع شاشة واضحة وذاكرة لآخر القراءات وكف مناسب لمحيط الذراع. أداة منزلية للمتابعة، ولا تُغني عن التشخيص الطبي.",
      "description_fr": "Tensiomètre électronique au bras avec écran lisible, mémoire des dernières mesures et brassard ajustable. Appareil de suivi à domicile qui ne remplace pas un diagnostic médical.",
      "brand": "MediHome",
      "size": "كف قابل للتعديل",
      "price": 6900,
      "old_price": null,
      "stock": 7,
      "is_active": true,
      "is_featured": true,
      "badge_ar": "مختار الصيدلي",
      "badge_fr": "Choix du pharmacien",
      "tags": [
        "tensiomètre",
        "tension",
        "pressure",
        "moniteur",
        "santé"
      ],
      "image_url": "assets/products/tensiometre-electronique.svg",
      "usage_ar": "اجلس مسترخيًا، ضع الكف في مستوى القلب، وتجنب الكلام أثناء القياس. راجع دليل الاستعمال المرفق.",
      "usage_fr": "S'asseoir détendu, placer le brassard au niveau du cœur et ne pas parler pendant la mesure. Consulter le mode d'emploi fourni.",
      "sort_order": 16
    },
    {
      "id": "glucometre",
      "category_id": "equipment",
      "name_ar": "جهاز قياس السكر + 25 شريطًا",
      "name_fr": "Glucomètre + 25 bandelettes",
      "short_desc_ar": "متابعة منزلية لنسبة السكر في الدم",
      "short_desc_fr": "Suivi à domicile de la glycémie",
      "description_ar": "جهاز محمول لقياس سكر الدم الشعري يحتاج إلى عينة صغيرة من الدم ويعرض النتيجة خلال ثوانٍ. يتضمن 25 شريط اختبار وإبرًا وعلبة لحفظ الجهاز. يُستخدم وفق إرشادات المختص.",
      "description_fr": "Lecteur portable de glycémie capillaire nécessitant une petite goutte de sang et affichant le résultat en quelques secondes. Livré avec 25 bandelettes, lancettes et étui de rangement. À utiliser selon les recommandations d'un professionnel de santé.",
      "brand": "MediHome",
      "size": "جهاز + 25 شريط",
      "price": 5500,
      "old_price": null,
      "stock": 6,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "glucomètre",
        "glycémie",
        "sucre",
        "diabète",
        "autotest"
      ],
      "image_url": "assets/products/glucometre.svg",
      "usage_ar": "راجع دليل الاستعمال وشروط الحفظ. لا تشارك الإبر أو المحاليل مع أشخاص آخرين.",
      "usage_fr": "Consulter le mode d'emploi et les conditions de conservation. Ne pas partager aiguilles ni solutions avec d'autres personnes.",
      "sort_order": 17
    },
    {
      "id": "thermometre-digital",
      "category_id": "equipment",
      "name_ar": "ميزان حرارة رقمي",
      "name_fr": "Thermomètre digital",
      "short_desc_ar": "قياس سريع لدرجة الحرارة في 10 ثوانٍ",
      "short_desc_fr": "Mesure rapide de la température en 10 secondes",
      "description_ar": "ميزان حرارة رقمي مرن الطرف بقراءة سريعة وشاشة LCD وصوت تنبيه عند انتهاء القياس، مع غطاء للحفظ. مناسب للاستعمال العائلي.",
      "description_fr": "Thermomètre digital à embout flexible, lecture rapide, écran LCD et signal sonore de fin de mesure, avec capuchon de rangement. Adapté à un usage familial.",
      "brand": "MediHome",
      "size": "قياس سريع",
      "price": 900,
      "old_price": null,
      "stock": 25,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "thermomètre",
        "température",
        "fièvre",
        "famille"
      ],
      "image_url": "assets/products/thermometre-digital.svg",
      "usage_ar": "يُعقم الطرف قبل وبعد كل استعمال، ويُستخدم حسب نوع القياس المحدد في الدليل.",
      "usage_fr": "Désinfecter l'embout avant et après chaque utilisation, suivre le mode de mesure indiqué dans la notice.",
      "sort_order": 18
    },
    {
      "id": "oxymetre-pouls",
      "category_id": "equipment",
      "name_ar": "مقياس تأكسج الدم SpO2",
      "name_fr": "Oxymètre de pouls SpO2",
      "short_desc_ar": "قياس سريع للتأكسج والنبض من الإصبع",
      "short_desc_fr": "Mesure rapide du SpO2 et du pouls au doigt",
      "description_ar": "جهاز صغير يُوضع على الإصبع لقياس تشبع الأكسجين في الدم (SpO2) ومعدل النبض، بشاشة واضحة وإيقاف تلقائي. أداة للمتابعة المنزلية وليست تشخيصًا طبيًا.",
      "description_fr": "Petit appareil à placer sur le doigt pour mesurer la saturation en oxygène (SpO2) et le pouls, avec écran clair et arrêt automatique. Outil de suivi à domicile, non destiné au diagnostic.",
      "brand": "MediHome",
      "size": "شاشة رقمية",
      "price": 2800,
      "old_price": null,
      "stock": 10,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "oxymètre",
        "spo2",
        "oxygène",
        "pouls",
        "saturation",
        "new"
      ],
      "image_url": "assets/products/oxymetre-pouls.svg",
      "usage_ar": "ضع الإصبع داخل الجهاز وابقَ ساكنًا حتى تثبت القراءة. تُفسَّر النتائج من طرف المختص.",
      "usage_fr": "Placer le doigt dans l'appareil et rester immobile jusqu'à stabilisation. Les résultats doivent être interprétés par un professionnel.",
      "sort_order": 19
    },
    {
      "id": "nebuliseur-compact",
      "category_id": "equipment",
      "name_ar": "جهاز بخار للاستنشاق المنزلي",
      "name_fr": "Nébuliseur compact",
      "short_desc_ar": "جهاز ضاغط للاستعمال المنزلي",
      "short_desc_fr": "Compresseur pour usage domestique",
      "description_ar": "جهاز بخار كهربائي ضاغط مع قناع للكبار وآخر للأطفال ومستلزمات الاستعمال، للاستعمال المنزلي وفق وصفة المختص. يُرجى استشارة الصيدلي قبل الاستخدام.",
      "description_fr": "Nébuliseur électrique à compresseur avec masque adulte, masque enfant et accessoires, pour usage domestique sur prescription d'un professionnel. Demander conseil au pharmacien avant utilisation.",
      "brand": "MediHome",
      "size": "مع قناعين",
      "price": 8500,
      "old_price": null,
      "stock": 0,
      "is_active": true,
      "is_featured": false,
      "badge_ar": null,
      "badge_fr": null,
      "tags": [
        "nébuliseur",
        "inhalation",
        "respiratoire",
        "compresseur"
      ],
      "image_url": "assets/products/nebuliseur-compact.svg",
      "usage_ar": "يُستخدم فقط وفق إرشادات الطبيب أو الصيدلي ودليل الاستعمال المرفق.",
      "usage_fr": "Utiliser uniquement selon les indications du médecin ou du pharmacien et le mode d'emploi fourni.",
      "sort_order": 20
    }
  ],
  "wilayas": [
    {
      "code": "01",
      "name_ar": "أدرار",
      "name_fr": "Adrar"
    },
    {
      "code": "02",
      "name_ar": "الشلف",
      "name_fr": "Chlef"
    },
    {
      "code": "03",
      "name_ar": "الأغواط",
      "name_fr": "Laghouat"
    },
    {
      "code": "04",
      "name_ar": "أم البواقي",
      "name_fr": "Oum El Bouaghi"
    },
    {
      "code": "05",
      "name_ar": "باتنة",
      "name_fr": "Batna"
    },
    {
      "code": "06",
      "name_ar": "بجاية",
      "name_fr": "Béjaïa"
    },
    {
      "code": "07",
      "name_ar": "بسكرة",
      "name_fr": "Biskra"
    },
    {
      "code": "08",
      "name_ar": "بشار",
      "name_fr": "Béchar"
    },
    {
      "code": "09",
      "name_ar": "البليدة",
      "name_fr": "Blida"
    },
    {
      "code": "10",
      "name_ar": "البويرة",
      "name_fr": "Bouira"
    },
    {
      "code": "11",
      "name_ar": "تمنراست",
      "name_fr": "Tamanrasset"
    },
    {
      "code": "12",
      "name_ar": "تبسة",
      "name_fr": "Tébessa"
    },
    {
      "code": "13",
      "name_ar": "تلمسان",
      "name_fr": "Tlemcen"
    },
    {
      "code": "14",
      "name_ar": "تيارت",
      "name_fr": "Tiaret"
    },
    {
      "code": "15",
      "name_ar": "تيزي وزو",
      "name_fr": "Tizi Ouzou"
    },
    {
      "code": "16",
      "name_ar": "الجزائر",
      "name_fr": "Alger"
    },
    {
      "code": "17",
      "name_ar": "الجلفة",
      "name_fr": "Djelfa"
    },
    {
      "code": "18",
      "name_ar": "جيجل",
      "name_fr": "Jijel"
    },
    {
      "code": "19",
      "name_ar": "سطيف",
      "name_fr": "Sétif"
    },
    {
      "code": "20",
      "name_ar": "سعيدة",
      "name_fr": "Saïda"
    },
    {
      "code": "21",
      "name_ar": "سكيكدة",
      "name_fr": "Skikda"
    },
    {
      "code": "22",
      "name_ar": "سيدي بلعباس",
      "name_fr": "Sidi Bel Abbès"
    },
    {
      "code": "23",
      "name_ar": "عنابة",
      "name_fr": "Annaba"
    },
    {
      "code": "24",
      "name_ar": "قالمة",
      "name_fr": "Guelma"
    },
    {
      "code": "25",
      "name_ar": "قسنطينة",
      "name_fr": "Constantine"
    },
    {
      "code": "26",
      "name_ar": "المدية",
      "name_fr": "Médéa"
    },
    {
      "code": "27",
      "name_ar": "مستغانم",
      "name_fr": "Mostaganem"
    },
    {
      "code": "28",
      "name_ar": "المسيلة",
      "name_fr": "M'Sila"
    },
    {
      "code": "29",
      "name_ar": "معسكر",
      "name_fr": "Mascara"
    },
    {
      "code": "30",
      "name_ar": "ورقلة",
      "name_fr": "Ouargla"
    },
    {
      "code": "31",
      "name_ar": "وهران",
      "name_fr": "Oran"
    },
    {
      "code": "32",
      "name_ar": "البيض",
      "name_fr": "El Bayadh"
    },
    {
      "code": "33",
      "name_ar": "إليزي",
      "name_fr": "Illizi"
    },
    {
      "code": "34",
      "name_ar": "برج بوعريريج",
      "name_fr": "Bordj Bou Arréridj"
    },
    {
      "code": "35",
      "name_ar": "بومرداس",
      "name_fr": "Boumerdès"
    },
    {
      "code": "36",
      "name_ar": "الطارف",
      "name_fr": "El Tarf"
    },
    {
      "code": "37",
      "name_ar": "تندوف",
      "name_fr": "Tindouf"
    },
    {
      "code": "38",
      "name_ar": "تيسمسيلت",
      "name_fr": "Tissemsilt"
    },
    {
      "code": "39",
      "name_ar": "الوادي",
      "name_fr": "El Oued"
    },
    {
      "code": "40",
      "name_ar": "خنشلة",
      "name_fr": "Khenchela"
    },
    {
      "code": "41",
      "name_ar": "سوق أهراس",
      "name_fr": "Souk Ahras"
    },
    {
      "code": "42",
      "name_ar": "تيبازة",
      "name_fr": "Tipaza"
    },
    {
      "code": "43",
      "name_ar": "ميلة",
      "name_fr": "Mila"
    },
    {
      "code": "44",
      "name_ar": "عين الدفلى",
      "name_fr": "Aïn Defla"
    },
    {
      "code": "45",
      "name_ar": "النعامة",
      "name_fr": "Naâma"
    },
    {
      "code": "46",
      "name_ar": "عين تموشنت",
      "name_fr": "Aïn Témouchent"
    },
    {
      "code": "47",
      "name_ar": "غرداية",
      "name_fr": "Ghardaïa"
    },
    {
      "code": "48",
      "name_ar": "غليزان",
      "name_fr": "Relizane"
    },
    {
      "code": "49",
      "name_ar": "تيميمون",
      "name_fr": "Timimoun"
    },
    {
      "code": "50",
      "name_ar": "برج باجي مختار",
      "name_fr": "Bordj Badji Mokhtar"
    },
    {
      "code": "51",
      "name_ar": "أولاد جلال",
      "name_fr": "Ouled Djellal"
    },
    {
      "code": "52",
      "name_ar": "بني عباس",
      "name_fr": "Béni Abbès"
    },
    {
      "code": "53",
      "name_ar": "عين صالح",
      "name_fr": "In Salah"
    },
    {
      "code": "54",
      "name_ar": "عين قزام",
      "name_fr": "In Guezzam"
    },
    {
      "code": "55",
      "name_ar": "تقرت",
      "name_fr": "Touggourt"
    },
    {
      "code": "56",
      "name_ar": "جانت",
      "name_fr": "Djanet"
    },
    {
      "code": "57",
      "name_ar": "المغير",
      "name_fr": "El M'Ghair"
    },
    {
      "code": "58",
      "name_ar": "المنيعة",
      "name_fr": "El Meniaa"
    }
  ],
  "demoOrders": [
    {
      "reference": "CMD-DEMO-7K2A",
      "customer_name": "أمينة بن سعيد",
      "phone": "0550123456",
      "wilaya_code": "47",
      "commune": "بونورة",
      "address": "حي إيدر، قرب المسجد العتيق",
      "delivery_method": "home",
      "payment_method": "cod",
      "notes": "الاتصال قبل الوصول من فضلكم.",
      "status": "new",
      "minutes_ago": 25,
      "items": [
        {
          "product_id": "gel-lavant-doux",
          "qty": 2
        },
        {
          "product_id": "serum-physiologique",
          "qty": 1
        },
        {
          "product_id": "fluide-solaire-spf50",
          "qty": 1
        }
      ]
    },
    {
      "reference": "CMD-DEMO-3M9D",
      "customer_name": "يوسف حمادي",
      "phone": "0661234567",
      "wilaya_code": "47",
      "commune": "بني يزقن",
      "address": "الاستلام من الصيدلية – حي إيدر",
      "delivery_method": "pickup",
      "payment_method": "cod",
      "notes": "",
      "status": "preparing",
      "minutes_ago": 180,
      "items": [
        {
          "product_id": "tensiometre-electronique",
          "qty": 1
        }
      ]
    },
    {
      "reference": "CMD-DEMO-8P4L",
      "customer_name": "خديجة مسعودي",
      "phone": "0770456789",
      "wilaya_code": "16",
      "commune": "باب الزوار",
      "address": "حي 5 جويلية، عمارة 8، رقم 14",
      "delivery_method": "home",
      "payment_method": "cod",
      "notes": "",
      "status": "out_for_delivery",
      "minutes_ago": 1500,
      "items": [
        {
          "product_id": "vitamine-c-1000",
          "qty": 1
        },
        {
          "product_id": "magnesium-b6",
          "qty": 1
        },
        {
          "product_id": "omega-3",
          "qty": 1
        }
      ]
    },
    {
      "reference": "CMD-DEMO-5T1Q",
      "customer_name": "عبد الرحمن بلقاسم",
      "phone": "0555987654",
      "wilaya_code": "47",
      "commune": "غرداية",
      "address": "وسط المدينة، قرب السوق المغطى",
      "delivery_method": "home",
      "payment_method": "cod",
      "notes": "يرجى الاتصال عند البوابة.",
      "status": "completed",
      "minutes_ago": 3000,
      "items": [
        {
          "product_id": "creme-hydratante",
          "qty": 1
        },
        {
          "product_id": "gel-nettoyant-purifiant",
          "qty": 1
        }
      ]
    },
    {
      "reference": "CMD-DEMO-9R6C",
      "customer_name": "سارة قويدر",
      "phone": "0668765432",
      "wilaya_code": "30",
      "commune": "ورقلة",
      "address": "حي النصر، قرب الصيدلية المركزية",
      "delivery_method": "home",
      "payment_method": "baridimob",
      "notes": "",
      "status": "cancelled",
      "minutes_ago": 4500,
      "items": [
        {
          "product_id": "huile-capillaire",
          "qty": 1
        }
      ]
    }
  ],
  "demoInquiries": [
    {
      "reference": "REQ-DEMO-2F8H",
      "customer_name": "فاطمة الزهراء عمراني",
      "phone": "0551112233",
      "inquiry_type": "prescription",
      "medicine_name": "L-Thyroxine 50 µg",
      "message": "وصفة طبية لوالدتي، هل الدواء متوفر حاليًا؟ وهل يمكنني إرسال صورة الوصفة؟",
      "attachment_name": null,
      "attachment_data": null,
      "status": "new",
      "admin_note": "",
      "minutes_ago": 15
    },
    {
      "reference": "REQ-DEMO-6B3J",
      "customer_name": "محمد الأمين سايح",
      "phone": "0662223344",
      "inquiry_type": "availability",
      "medicine_name": "Ventoline 100 µg",
      "message": "هل تتوفر بخاخة Ventoline حاليًا؟",
      "attachment_name": null,
      "attachment_data": null,
      "status": "available",
      "admin_note": "تم الرد عبر الواتساب وتأكيد التوفر.",
      "minutes_ago": 310
    },
    {
      "reference": "REQ-DEMO-4N7V",
      "customer_name": "نادية حجاج",
      "phone": "0773334455",
      "inquiry_type": "consultation",
      "medicine_name": "",
      "message": "هل يمكن استخدام واقي الشمس للأطفال بعمر 6 أشهر؟",
      "attachment_name": null,
      "attachment_data": null,
      "status": "answered",
      "admin_note": "تمت الإجابة وتوجيه الزبونة لاستشارة الطبيب المتابع.",
      "minutes_ago": 1600
    },
    {
      "reference": "REQ-DEMO-1X5W",
      "customer_name": "إبراهيم زيدان",
      "phone": "0654445566",
      "inquiry_type": "availability",
      "medicine_name": "Augmentin 1g",
      "message": "أحتاج إلى هذا الدواء بوصفة من الطبيب، هل هو متوفر؟",
      "attachment_name": null,
      "attachment_data": null,
      "status": "unavailable",
      "admin_note": "أبلغنا الزبون بعدم التوفر حاليًا.",
      "minutes_ago": 2600
    }
  ]
};

export const STORE = {
  nameAr: '?????? ??? ?????? ???????',
  nameFr: 'Pharmacie Abdelaziz Ibrahim',
  cityAr: '??????? ??????',
  cityFr: 'Bounoura, Gharda?a',
  addressAr: '?? ????? ?? ???? / ??????? ????? ?????? ? ???????',
  addressFr: 'Hay Idder, Beni Isguen / Bounoura, Wilaya de Gharda?a ? Alg?rie',
  defaultPhone: '0559784153',
  defaultWhatsapp: '213559784153',
  consultTextAr: '?????? ????? ?????? ??? ?????? ???????? ???? ?????? ?? ???? ???? ?? ?????????',
  consultTextFr: "Bonjour Pharmacie Abdelaziz Ibrahim, je souhaite v?rifier la disponibilit? d'un m?dicament ou demander un conseil",
};
