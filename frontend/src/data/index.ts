export interface ServiceItemData {
  id: number;
  number: string;
  slug: string;
  title: string;
  category: 'Surgical' | 'Cosmetic' | 'Restorative' | 'Preventive';
  categoryLabel: string;
  description: string;
  desc: string; // compatibility alias
  benefits: string[];
  tags: string[];
  duration: string;
  image: string;
  img: string; // compatibility alias
}

export const services: ServiceItemData[] = [
  {
    id: 1,
    number: "01",
    slug: "dental-implants",
    title: "Dental Implants",
    category: "Surgical",
    categoryLabel: "IMPLANTOLOGY & SURGERY",
    description: "Durable computer-guided titanium implants and lifelike ceramic crowns designed to restore biting strength and jaw health.",
    desc: "Precision computer-guided titanium implants designed to restore biting strength.",
    benefits: ["Sub-millimeter 3D guided placement", "Long-term, natural tooth replacement", "Prevents bone loss & facial sagging"],
    tags: ["Titanium Implants", "Full Arch & Single", "Bone Preservation"],
    duration: "Phased Care",
    image: "/images/services/dental implants.webp",
    img: "/images/services/dental implants.webp"
  },
  {
    id: 2,
    number: "02",
    slug: "smile-design",
    title: "Smile Design",
    category: "Cosmetic",
    categoryLabel: "AESTHETIC ARCHITECTURE",
    description: "Bespoke digital smile simulations, porcelain veneers, and facial harmony mapping designed for your ideal natural aesthetics.",
    desc: "Bespoke digital smile simulations and custom ceramic veneers for ideal harmony.",
    benefits: ["3D digital aesthetic preview", "Custom shade-matched porcelain", "Minimally invasive enamel preservation"],
    tags: ["Digital Smile Analysis", "Porcelain Veneers", "Facial Harmony"],
    duration: "2–3 Visits",
    image: "/images/services/smile designing.webp",
    img: "/images/services/smile designing.webp"
  },
  {
    id: 3,
    number: "03",
    slug: "clear-aligners",
    title: "Clear Aligners",
    category: "Cosmetic",
    categoryLabel: "DISCREET ORTHODONTICS",
    description: "Virtually invisible, custom-molded transparent aligners to gently straighten teeth without metal brackets or wires.",
    desc: "Virtually invisible transparent aligners to gently straighten teeth without wires.",
    benefits: ["100% wire-free & removable", "Eat and brush with complete freedom", "Computer-planned progressive realignment"],
    tags: ["Invisalign / Clear Trays", "Removable Convenience", "Discreet Straightening"],
    duration: "6–12 Months",
    image: "/images/services/cosmetic dentistry.webp",
    img: "/images/services/cosmetic dentistry.webp"
  },
  {
    id: 4,
    number: "04",
    slug: "root-canal-treatment",
    title: "Root Canal Treatment",
    category: "Restorative",
    categoryLabel: "ENDODONTIC EXCELLENCE",
    description: "Microscopic endodontic therapy to gently eliminate deep tooth infection and help preserve your natural tooth.",
    desc: "Microscopic, gentle therapy to eliminate infection and help save your natural tooth.",
    benefits: ["Targeted, profound local numbing", "High-magnification microscopic precision", "Designed to preserve your natural tooth root"],
    tags: ["Gentle Endodontics", "Microscopic Precision", "Tooth Saving"],
    duration: "1–2 Visits",
    image: "/images/services/root canal.webp",
    img: "/images/services/root canal.webp"
  },
  {
    id: 5,
    number: "05",
    slug: "crown-and-bridge",
    title: "Crown and Bridge",
    category: "Restorative",
    categoryLabel: "PROSTHODONTICS",
    description: "High-strength monolithic zirconia crowns and fixed bridges crafted to protect damaged teeth and fill missing gaps seamlessly.",
    desc: "High-strength zirconia crowns and fixed bridges to protect damaged teeth.",
    benefits: ["Sub-micron digital margin fit", "High-translucency natural ceramics", "Restores comfortable, effective chewing function"],
    tags: ["Zirconia Ceramics", "Fixed Bridgework", "Long-Term Protection"],
    duration: "1–2 Visits",
    image: "/images/services/restorative care.webp",
    img: "/images/services/restorative care.webp"
  },
  {
    id: 6,
    number: "06",
    slug: "wisdom-tooth-removal",
    title: "Wisdom Tooth Removal",
    category: "Surgical",
    categoryLabel: "ORAL SURGERY",
    description: "Safe, calm extraction of impacted third molars with anxiety-free sedation and advanced PRF healing protocols.",
    desc: "Safe, calm extraction of impacted third molars with anxiety-free sedation.",
    benefits: ["Gentle twilight sedation options", "Prevents crowding & nerve damage", "Rapid healing & minimal downtime"],
    tags: ["Impacted Molars", "Sedation Comfort", "Fast Recovery"],
    duration: "45–60 Mins",
    image: "/images/services/implantology.webp",
    img: "/images/services/implantology.webp"
  },
  {
    id: 7,
    number: "07",
    slug: "minor-oral-surgery",
    title: "Minor Oral Surgery",
    category: "Surgical",
    categoryLabel: "SURGICAL CARE",
    description: "Precise clinical surgical treatments including frenectomies, cyst enucleation, biopsy, and pre-prosthetic ridge contouring.",
    desc: "Precise clinical surgical treatments with hospital-grade sterile operating protocols.",
    benefits: ["Sterile hospital-grade operating protocol", "Microsurgical instruments for minimal trauma", "Accelerated tissue recovery"],
    tags: ["Frenectomy & Biopsy", "Microsurgery", "Sedation Available"],
    duration: "30–60 Mins",
    image: "/images/gallery/suite-1.webp",
    img: "/images/gallery/suite-1.webp"
  },
  {
    id: 8,
    number: "08",
    slug: "teeth-whitening",
    title: "Teeth Whitening",
    category: "Cosmetic",
    categoryLabel: "AESTHETICS",
    description: "Clinical laser whitening lightening enamel up to 8 shades in a single comfortable, peroxide-monitored appointment.",
    desc: "Clinical laser whitening brightening enamel up to 8 shades in a single visit.",
    benefits: ["Noticeably brighter smile in one visit", "Specially formulated anti-sensitivity gel", "Long-lasting radiant enamel glow"],
    tags: ["Laser Brightening", "Reduced Sensitivity Formula", "Rapid Radiance"],
    duration: "60 Mins",
    image: "/images/services/service-whitening.webp",
    img: "/images/services/service-whitening.webp"
  },
  {
    id: 9,
    number: "09",
    slug: "dental-cavity-restoration",
    title: "Dental Cavity Restoration",
    category: "Preventive",
    categoryLabel: "BIOMIMETIC RESTORATION",
    description: "Mercury-free tooth-colored nano-composite restorations bonded biomimetically to reinforce tooth enamel invisibly.",
    desc: "Mercury-free composite restorations bonded biomimetically to reinforce enamel.",
    benefits: ["Natural enamel shade matching", "BPA-free & mercury-free composites", "Prevents recurring decay"],
    tags: ["Composite Fillings", "Biomimetic Enamel", "Decay Protection"],
    duration: "30–45 Mins",
    image: "/images/services/service-cleaning.webp",
    img: "/images/services/service-cleaning.webp"
  },
  {
    id: 10,
    number: "10",
    slug: "laser-soft-tissue-treatment",
    title: "Laser Soft Tissue Treatment",
    category: "Preventive",
    categoryLabel: "ADVANCED LASER",
    description: "Minimally invasive dental diode laser therapy for gummy smile correction, aesthetic gingival sculpting, and periodontal care.",
    desc: "Minimally invasive diode laser therapy for gummy smile correction & gum contouring.",
    benefits: ["Virtually bloodless & stitch-free", "Immediate sterilization & fast healing", "Precision aesthetic gumline sculpting"],
    tags: ["Diode Laser Tech", "Gingival Sculpting", "No Stitches"],
    duration: "30–45 Mins",
    image: "/images/gallery/suite-2.webp",
    img: "/images/gallery/suite-2.webp"
  },
  {
    id: 11,
    number: "11",
    slug: "diagnostic-opg-and-cbct",
    title: "Diagnostic OPG and CBCT",
    category: "Preventive",
    categoryLabel: "DIGITAL DIAGNOSTICS",
    description: "Ultra-low-radiation 3D Cone Beam Computed Tomography (CBCT) and full panoramic OPG radiography for clinical clarity.",
    desc: "Ultra-low radiation 3D CBCT scans and digital panoramic OPG radiography.",
    benefits: ["Sub-millimeter 3D bone volume imaging", "Ultra-low dose radiation technology", "Instant chairside digital report"],
    tags: ["3D CBCT Scans", "Digital OPG", "Sub-Millimeter Accuracy"],
    duration: "15 Mins",
    image: "/images/gallery/suite-3.webp",
    img: "/images/gallery/suite-3.webp"
  },
  {
    id: 12,
    number: "12",
    slug: "geriatric-dental-care",
    title: "Geriatric Dental Care",
    category: "Preventive",
    categoryLabel: "SENIOR DENTISTRY",
    description: "Empathetic, specialized dental treatments for elderly patients, including custom comfortable dentures, dry mouth therapy, and gentle preventive care.",
    desc: "Empathetic, specialized dental treatments for elderly patients and denture comfort.",
    benefits: ["Comfort-first respectful hospitality", "Specialized denture stabilization", "Complete senior oral healthcare"],
    tags: ["Senior Comfort", "Full & Partial Dentures", "Dry Mouth Care"],
    duration: "Comprehensive",
    image: "/images/gallery/suite-4.webp",
    img: "/images/gallery/suite-4.webp"
  }
];

// Top 5 services for Home Page
export const homeServices = services.slice(0, 5);

export const treatments = services.map(s => ({
  slug: s.slug,
  title: s.title,
  subtitle: s.categoryLabel,
  description: s.description,
  benefits: s.benefits.slice(0, 2),
  metadata: [s.category, s.duration, s.tags[0]]
}));

export const clinicians = [
  {
    id: 'doc1',
    name: "Dr. Amit Kumar",
    title: "Chief Dental Surgeon & Founder",
    desc: "Over 15 years of dedicated clinical experience in cosmetic smile makeovers and gentle dental care.",
    tags: ["Cosmetic Dentistry", "Veneers"],
    img: "https://lh3.googleusercontent.com/aida-public/AB6AXuDjsF7fRecc_cpRYBxWO2uQqv6p5QiEK2qMKVen5ACqtO1EOb-RzirP3c2f40XbOSsurGlWYbyFcj1XzHMM1OOnIc6XHn2seIDn0Md_trhN2S-LX_IuS-1U1FlUX7Meoq7D_iUJM5j5HcPj0LC5aNeHyxqewceMim6JSE-TNleAq6DFd7uNO1cQpGhlTzDHwNpFqUpmhbimNJFjNbEhPBRYEiHEmbKx4ZlHBY0bqJ8_ZCmIWWS_uj0uc6JH06oCvYNAk24"
  },
  {
    id: 'doc2',
    name: "Dr. Sarah Jenkins",
    title: "Prosthodontist Specialist",
    desc: "Specializing in dental crowns, bridges, and full mouth restorative comfort.",
    tags: ["Restorative", "Crowns & Bridges"],
    img: "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?q=80&w=800&auto=format&fit=crop"
  },
  {
    id: 'doc3',
    name: "Dr. Michael Chang",
    title: "Implant Surgeon",
    desc: "Expert in 3D computer-guided dental implants and gentle tooth extractions.",
    tags: ["Implantology", "Oral Surgery"],
    img: "https://images.unsplash.com/photo-1622253692010-333f2da6031d?q=80&w=800&auto=format&fit=crop"
  }
];

export interface PatientReview {
  text: string;
  author: string;
  rating?: number;
  date?: string;
  source?: 'Google';
  url?: string;
  avatar?: string;
}

export const testimonials: PatientReview[] = [
  {
    text: "I had an excellent experience at Doctor Amit Kumar’s KUSH clinic! I went in for a wisdom tooth extraction, and the entire procedure was completed in just one sitting with great care and precision. Dr. Amit not only ensured a painless experience but also provided detailed before-care and after-care instructions. The clinic is extremely hygienic, and the staff is professional and welcoming.",
    author: "Hiranya Haridas",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/YDlUCg9hif04nnb27",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXO_6LdsSD-YqTLGzDnmhZFh1YNENchoW7yxPJYzgw8Hnm0mbR8=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr. Amit is a great dentist! Friendly staff and excellent care. He’s professional, gentle, and efficient. Highly recommended",
    author: "Samyak J",
    rating: 5,
    date: "5 months ago",
    source: "Google",
    url: "https://share.google/iXrYpQfXtNNmjewcJ",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXpfQSAa0rEbIIVtfKyJ5W-VAYK-QB7I_-wy5crTyVc8Luefco=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr. Amith is a very experienced doctor. He treated my mother’s teeth and removed the decayed teeth very carefully. He is one of the best doctors in Bangalore. He also fixed the denture very carefully and professionally.",
    author: "shan kar",
    rating: 5,
    date: "6 months ago",
    source: "Google",
    url: "https://share.google/LncA9ybAB1R3xKCho",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocKUXWoiLtd4rQQAKviUouEcbnlcMmxFgreg-5g9vzsYqR3MqA=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Very nice experience. The doctor is really very good and welcoming. I did a RCT previously at a different place but got failed due to some reasons. Amit sir treated it really very well and it looks fine now. Must visited for both children and adults.",
    author: "Sweta Ghosh",
    rating: 5,
    date: "5 months ago",
    source: "Google",
    url: "https://share.google/qotRClk7xfCgnwgQo",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXTMDRw9xQ6Mx0hZJQJVYCj2qQndSXGgjw1B7X3G0wykTz2e613=w36-h36-p-rp-mo-br100"
  },
  {
    text: "excellent treatment from dr. Amit. Very trustworthy and friendly. He is our family dentist. Highly recommend him",
    author: "NewMelchizedec sundararaj",
    rating: 5,
    date: "6 months ago",
    source: "Google",
    url: "https://share.google/IHoW6tVYPzo55SIEo",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjUi9Co0sUiyIyYHdzUJEEhwCuW7iCC_coIbtJoreZoT0am1QMgi=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "Very experienced doctor..makes sure pt is feeling good till the end of the procedure.. Very good with kids as well..lots of patience doctor has..over all recommend this place for kids..as well as for adults",
    author: "shailaja v",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/HEJ0HqOCebNkSQ5eu",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXXopNNBz3bQ9jP1TD9giSlFrs4ZF9OiYZM3eXn2lzdUZUB22vv=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Hi Dr Amitha sir very nice doctor im take treat ment I’m still more then 7 years I’m seeing doctor so much care and Frindly thanks doctor",
    author: "Manikanta",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/rxho9Yue0Ukw2bT8K",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjWHEMsG3SiaNP9-z8f5ODQEVR1kW-dfnsxwItelljt4Tq4Bh3I9=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Doctor has much experience and will treat very nicely and professionally",
    author: "Chinthakunta Mamatha",
    rating: 5,
    date: "9 months ago",
    source: "Google",
    url: "https://share.google/g0kHLjC2uFh6M5gU0",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjVFd9fBCiiE_cLCIQv07cUYmndfK95QOKqdfOeqlLJ4LjQJa08=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Nice experience and Dr Amit has very good expertise on tooth extraction. Highly recommendable.",
    author: "anurag s",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/lFSo3y6GWvqjPHckw",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocJH1mYHfm4VI0xgHGsTIxR3Ng9rmAjOeToRpRaPNXKsYgBCrA=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Having consulted Dr Amit for last 15 or more years ,can vouch for his professional expertise,gentle behavior and expert management of even complicated cases.He is also very patient in addressing concerns .",
    author: "Dr jyoti balgopal",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/Wr4qivUPsLtSjsxEI",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjU4WrUxR3iu1Fdu50_WfJy5X9-005DHhx9XfiYA-Ghs6l_rMA=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "Dr. Amit is a fantastic dentist! Friendly staff, modern office, and top-notch care. Highly recommend!",
    author: "sumit kumar",
    rating: 5,
    date: "Edited 2 years ago",
    source: "Google",
    url: "https://share.google/cksRK4hsFsPkolqcg",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocLTwtwFDht10KknUntrihjXrUzJ5Rzc8XSmljBbdHGFgCV0wA=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "I liked the service here very much and the behavior of the staff and doctor here was also very good, definitely visit once for teeth related diseases we are very satisfied.",
    author: "abhishek kumar",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/jWMLVBydS2VWhAxuX",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjV7gFx5bUMtPCfe27QVDwUWNUq6mOMtAbNIIgHZmfruMy6xogDr=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "I'm in to this clinic from past 10years ,Dr Amit sir does the treatment without pain ,he explains the procedure step after step so I don't feel nervous........ Highly recommend this place......",
    author: "bhavani prabhu",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/gS4XRHZuEOgi548Ym",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocJAa5b0pmSz44VN5q6lE3PXoYULY6lPzN7n03sPiIhAC5Rop7U=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "Went 5 years ago for wisdom teeth extraction. Recently search for the same dr and did some extraction and corrections. No issues. Good dr",
    author: "நிலவினாவின் ஒளி அலை",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/WTNQBzz3ZBHUiQauC",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjV5Vtvk-vitCzZiyThWN5A1GUJi4fwep1XTU4sKdQIEnV8NNQ6D=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Good dentist and explains everything clearly to his patients",
    author: "Joyce Akila",
    rating: 5,
    date: "6 months ago",
    source: "Google",
    url: "https://share.google/bbMRwbaywNBjg6W4Y",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocLTMJUdGuhdVxyBGSyCtq6SGE7HS5hpoR7TfkD61AeF8kpXdw=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Had tooth implant. Experience with Kush clinic and Amit was nice. Very clam and clear in explaining the process.",
    author: "santhosh kumaran",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/SRs4YsqFe46MZU8uK",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocIPd3dlnbFPG9gsiVVLjN7d_wwXBwcIAmMXsHRuubaERcnPQA=w36-h36-p-rp-mo-br100"
  },
  {
    text: "my mother's dental treatment went through very well. Dr Amit saved 3 tooth, very experienced doctor and his explanation to the problem is excellent.",
    author: "Raghu Krishna",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/CO3YrEXWNwbtka35N",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocJOwOeV4CgjEgw3j_qb9s1gd_2bkBa8uuLqo61Xb7zBJKls=w36-h36-p-rp-mo-br100"
  },
  {
    text: "A perfect centre for dental treatment. Aesthetic looks, proper sterile techniques, and most important professional expertise of Dr Amit and Dr Rishika. We were completely satisfied with the treatment.",
    author: "arundhati gadwe",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/t1S28AEVlQS0P4kgr",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocIg_NeiXTwcKu4BPeTQ9hc2Iqv0V2tNtC24-fXQle3KKzNr_g=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr Amit is really good. I have been visiting for my wife and son and the treatment so far are really good and satisfactory.",
    author: "Pramod Das",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/8rOWDFmHQIK1MwF3J",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjW4cve2f2e0DGSV_6kVYZ-gl5dvYq2Q1QQJ7PujRh9r3FvpY-vC=w36-h36-p-rp-mo-br100"
  },
  {
    text: "I've been visiting kush clinic for the past 2 years and honestly the doctor is amazing and takes personal care of us. Had a really amazing experience",
    author: "varsshini saravanan",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/WYDlHRuaIsrmjlC7m",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocIXh4ZeQdmjf_O6mGBOoWxeut-keT-DvQ6tW54fjJ0gSx90hA=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr Amit is an excellent Dental Surgeon. Very experienced, very capable, outstanding manners and has a smile for all and an awesome Dentist",
    author: "Sadanand Gopal",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/ZPwIVCpI5XXQJdOC1",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocLlBGxCBu0AfdAmuX96yuph4I0-9YdsHr-AuWt8hRQ2tCbJ4Os=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr Amit is very good and understands the problem and does suggest the best treatment. I have done RCT and 2 GCI fillup",
    author: "Gourab Paul",
    rating: 5,
    date: "10 months ago",
    source: "Google",
    url: "https://share.google/1QzLxFKZRdjqlpMHe",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjVUlutxrB3vx2BQr66i8SnufNXCLwMeSBAQW0rSGhzUqM1EWvik=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "Very good doctor,gives honest opinion on treatments.",
    author: "Nilesh Ladha",
    rating: 5,
    date: "6 months ago",
    source: "Google",
    url: "https://share.google/evOZMoKDHowhuYYn5",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXrC2YIT7hW-i2K4BctlfWrc3no-w2451IjYI_iqlVB8Z0Bh3Av=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Thank you, Amit Doctor. for your excellent care and professionalism. The treatment was smooth, and I really appreciate your friendly approach and attention to detail.",
    author: "Bhimashankar Patil",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/T3vc4kbntmPmPQlwj",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocI6s_w5U9MQWGtlAEc6p4cD0jPSDc_pxvN0LN3_jIpJxkkrow=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr. Amit kumar and his team had gone out of his way to make excellent quality denture for my 90 year old father. I was very impressed with their commitment, patience and perseverance to complete the work to the satisfaction of my father.",
    author: "Dilip Thakur",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/qF8BgQYRKgiAu5rPg",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocIkVridqAvyZiI_HfWUN1RQdbUnGaVKfWKr20KQ8SE6ABX_pA=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Best clinic for all your dental needs. Dr. Amit is super professional and gives a lot of time to their patients. His diagnosis and treatment is always on point. Highly recommended!!!",
    author: "Barun Singhania",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/8uVYxN50xAn9Ha4MY",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXpPea1YDC7jSwesH1kj_npefohmH45y9ZrK-PQEj3JKm-pliia8Q=w36-h36-p-rp-mo-br100"
  },
  {
    text: "this is a very good clinic . I got my brothers treatment. Smile had improved very much. Doctor's are very friendly. .Any teeth problem , u can show there. Like.. root canal .Composite .wisdom teeth surgery Cavity., teeth Scaling ..etc",
    author: "Pankaj Malik",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/Uucshrpdab0dNzFLn",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXqmhQrKWtam5MDj1jmhv7hnUEXc-Bt31BMgCyIvMHcYWI81jo2=w36-h36-p-rp-mo-br100"
  },
  {
    text: "I recommend Dr Amit for the good treatment I had taken for my root canal’s, filling etc. Dr Amit is a genuine Dr who will not recommend unnecessary procedures and treatment. He has soft hands and he remembers his patients well. The other Dr. Aishwarya is also a good dentist. Overall this is a good dental clinic and much needed for Balagere area.",
    author: "John Thomas",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/Z2UltlY9pRIbfbzJi",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjWXm2EhiyebS46wVqx3wR0bOzEjEwXOVLSy0xc2mcEbKrJYXFP53g=w36-h36-p-rp-mo-ba12-br100"
  },
  {
    text: "I have found it to be the best dental clinic in Bangalore. My wife got all her teeth removed and it was completely implemented and there was no problem. Whenever I have a problem with my teeth, I go to the kind and gentle Dr. and feel immediate relief",
    author: "suresh kumar ojha",
    rating: 5,
    date: "Edited a year ago",
    source: "Google",
    url: "https://share.google/TlDOjyKHAnCwu1LSi",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjXLhbxRpRtiT4CFxdrucqU6Uvp46p4yENhx-0rt1aMWgt_cFtXr=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Kush dental serves the best care all-round. Dr. Amit and his team work coordinately to give patient the qualitative care. Dr. Amit give the top facility in tooth cleaning or his expertise branch in oral surgery - extractions. All goes smooth. The team can be well trusted.",
    author: "Yashaswini M",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/NkIXac4CB8Pm3c3Ab",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjV9pmH1htXG0tlI4MQ5bSCIk8X6KTX8s8QHz_TNeuihw31DGeA=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Excellent service with highly experienced doctors is the attraction of this clinic. Feeling lucky having Dr Amit available always during the tough time of dental issues and his excellent approach. Highly recommended to all for a long term satisfaction.",
    author: "dhiroj kumar",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/ttJLD1L0ei9AYwf3r",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjUJj4eA-Tt5o2lGBjI0D5EFddiucEbnEJw99LQREE6VKDxyJD8F=w36-h36-p-rp-mo-br100"
  },
  {
    text: "I recently visited Dr.Amit for a routine checkup and was thoroughly impressed with the exceptional service I received. He was professional, polite, and explained everything clearly. The staff was friendly and welcoming, ensuring I had a pleasant experience throughout the appointment. I highly recommend Dr. Amit to anyone seeking any dental check ups.",
    author: "Ragam Sridhar",
    rating: 5,
    date: "2 years ago",
    source: "Google",
    url: "https://share.google/c3LiYYCp7AAYplKWU",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocLA9mUL8O2PUrLMoUq-b6igD-6408xyYTwR1EXngC1VI6y7Vw=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr Amit is genuine and not driven by financial gain. He doesn't suggest unnecessary procedures or treatments. He is also incredibly kind and knowledgeable, making the entire process feel straightforward. Highly recommended!",
    author: "Arun Anbu",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/8ipvRvcGSmaoG1X4i",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjX8AoO_kV_oEiW7mwec4YyBArK331CLViOFs0jp6LRN2huCWAgF=w36-h36-p-rp-mo-br100"
  },
  {
    text: "I visited Kush dental in balagere road Varthur. Dr Aishwarya is really good. She did investigate the problem thoroughly especially the cavitiies that might arise and addressed them. She is not money minded. She took a cautious call for removing the additional tooth and asked to watch out for symptoms instead. I recommend her for kids especially who can't really tell their concerns properly.",
    author: "sudheer kamboji",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/xoDpAfIlJn65fBrqf",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjV1OamAz0n-AxpE6darrQ21XrWCE2fVyfpITp1YJprtHFBM89o=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Excellent and empathetic professional approach of Dr. Amit encouraged me to work on my extremely damaged teeth. His vast knowledge and expertise offers multiple options for dental health. My wife too got a artificial teeth (to fill the gap between two front teeth) which enhanced her facial appearance.",
    author: "Dr R K Gupta",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/Jl7zHY58tI9GO3sY3",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocIWo3FpCnrOlG8q585E4FjfiK9E2A4Fw7ydCivVRWEE6GcM1A=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Very satisfied with my dental implant experience at Kush Dental Clinic, Marathahalli. The doctor is skilled, patient, and make you feel comfortable throughout.",
    author: "sachin das",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/OcEnmF7ZV4XG9GKOO",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocKIS_95vQrFigGtNTMHAMjl8n5sEXKO9Xyru5A8-g2y77iT=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Visited to Kush Dental Clinic for front tooth problem. I was having pujas in that week. Dr. Amit has done a small surgery to remove front tooth abscess. The wound is healed within three days.stitches removed. He prescribed medicine and given precise instructions which helped. There was no pain and not any discomfort in reciting mantras after surgery. I recommend him everyone for any kind of dental problems. He is well organised with no nonsense attitude. Charges were reasonable. Thanks.",
    author: "Nandkumar swami",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/XtFvbUXeHtl9yJeSf",
    avatar: "https://lh3.googleusercontent.com/a-/ALV-UjUKHQlTeWqTx2wtMpuYfXKxQejUmYqV1IUG0COdix3SX_ui8rYI=w36-h36-p-rp-mo-br100"
  },
  {
    text: "Dr. Amit is a very good doctor. He is always suggesting the best option for the treatment and not confusing the patient and forcing for root canal. I really appreciate the the way he is taking care of the patients.",
    author: "Ratnabali Pal",
    rating: 5,
    date: "a year ago",
    source: "Google",
    url: "https://share.google/atMDo2a1K88Cv8RD3",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocKiBO1gB7wnX_fgb6ktfQp8g3fh6f5j_moT8hB_prtLb55ABvGB=w36-h36-p-rp-mo-br100"
  },
  {
    text: "I have been going to Dr Amit for over 5 years now. He is a very professional and a highly qualified dentist. Dr. Amit takes time to explain the details of the treatment to the patient. Very gentle and soft spoken with a pleasant demeanour",
    author: "Nithin Shanbhag",
    rating: 5,
    date: "10 months ago",
    source: "Google",
    url: "https://share.google/mJQ5wjiVMC6oxoTUW",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocKRBIJInYR1MD9rvD643s8BT-WmIztxzrkg6KEQayGwyI8j7LM6=w36-h36-p-rp-mo-ba12-br100"
  }
];

export const faqs = [
  {
    question: "Do you offer painless or sedation dentistry?",
    answer: "Yes. We offer gentle local numbing and mild sedation options to keep your dental visit relaxed and comfortable."
  },
  {
    question: "How long do porcelain veneers last?",
    answer: "With daily brushing and regular dental cleanings, quality porcelain veneers last 10 to 15 years or longer."
  },
  {
    question: "How do I book my first dental checkup?",
    answer: "You can book online in under a minute or call our clinic desk. We will examine your teeth and explain every option clearly."
  }
];

export const featuredArticles = [
  {
    category: "Clinic Design",
    title: "Designing for Serenity",
    excerpt: "How our clinic's architecture and interior design contribute to a calming, restorative patient experience.",
    image: "https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=800&auto=format&fit=crop"
  },
  {
    category: "Innovation",
    title: "The Digital Workflow",
    excerpt: "Exploring how CBCT imaging and intraoral scanning elevate clinical precision to unprecedented levels.",
    image: "https://images.unsplash.com/photo-1579684385127-1ef15d508118?q=80&w=800&auto=format&fit=crop"
  },
  {
    category: "Cosmetics",
    title: "The Biomimetic Approach",
    excerpt: "Achieving naturally beautiful results by mimicking the structure and properties of natural teeth.",
    image: "https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800&auto=format&fit=crop"
  },
  {
    category: "Perspective",
    title: "Artistry in Dentistry",
    excerpt: "A look at the meticulous craftsmanship required to create custom porcelain restorations.",
    image: "https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?q=80&w=800&auto=format&fit=crop"
  }
];

export const articlesList = [
  {
    date: "Nov 12, 2024",
    title: "Understanding the Longevity of Dental Implants",
    excerpt: "An exploration of the factors that contribute to the long-term success of implant restorations, from surgical precision to daily care routines."
  },
  {
    date: "Oct 28, 2024",
    title: "The Evolution of Clear Aligners",
    excerpt: "How advanced software and materials have transformed orthodontic treatments, making them more discreet and effective than ever before."
  },
  {
    date: "Oct 15, 2024",
    title: "Preparing for Your Smile Makeover",
    excerpt: "A comprehensive guide to the consultation process and what to expect when beginning your journey to a revitalized smile."
  },
  {
    date: "Sep 05, 2024",
    title: "Case Study: Full Mouth Rehabilitation",
    excerpt: "A clinical breakdown of a complex restorative case utilizing biomimetic materials and 3D implant planning for optimal results."
  }
];

export interface BlogPost {
  id: number;
  title: string;
  excerpt: string;
  image: string;
  category: string;
  author: string;
  authorRole: string;
  authorAvatar: string;
  date: string;
  readTime: string;
  tags: string[];
  introduction: string;
  sections: {
    heading: string;
    body: string[];
    highlight?: string;
  }[];
  quote?: {
    text: string;
    author: string;
  };
  keyTakeaways: string[];
}

export const blogPosts: BlogPost[] = [
  {
    id: 1,
    title: "Digital Smile Design: The Science of Facial Harmony",
    excerpt: "How our clinic utilizes 3D facial mapping and Golden Ratio metrics to craft bespoke porcelain veneers that naturally flatter your unique features.",
    image: "/images/blog/blog1.webp",
    category: "Cosmetics",
    author: "Dr. Amit Kumar",
    authorRole: "Lead Aesthetic Prosthodontist & Founder",
    authorAvatar: "https://lh3.googleusercontent.com/aida-public/AB6AXuDjsF7fRecc_cpRYBxWO2uQqv6p5QiEK2qMKVen5ACqtO1EOb-RzirP3c2f40XbOSsurGlWYbyFcj1XzHMM1OOnIc6XHn2seIDn0Md_trhN2S-LX_IuS-1U1FlUX7Meoq7D_iUJM5j5HcPj0LC5aNeHyxqewceMim6JSE-TNleAq6DFd7uNO1cQpGhlTzDHwNpFqUpmhbimNJFjNbEhPBRYEiHEmbKx4ZlHBY0bqJ8_ZCmIWWS_uj0uc6JH06oCvYNAk24",
    date: "24 Aug 2026",
    readTime: "5 min read",
    tags: ["Cosmetics", "Digital Smile Design", "Porcelain Veneers", "Facial Aesthetics"],
    introduction: "Modern cosmetic dentistry is no longer a one-size-fits-all discipline. At Kush Dental Clinic, our Digital Smile Design (DSD) philosophy blends high-definition facial videography, Golden Ratio anatomical proportions, and microscopic ceramic craftsmanship to build smiles that appear effortlessly natural.",
    sections: [
      {
        heading: "The Geometric Golden Ratio in Dental Aesthetics",
        body: [
          "Every face possesses intrinsic symmetry and proportions that govern visual harmony. Using 3D facial scanning, we analyze the interpupillary line, lip dynamic curvature during authentic laughter, and the phonetic midline.",
          "Rather than imposing unnaturally bright or blocky teeth, we evaluate micro-translucency, incisal edge contours, and surface texture to reflect ambient light just like virgin enamel."
        ],
        highlight: "By mapping 48 distinct facial anatomical landmarks, each restoration is engineered to complement your natural smile dynamics."
      },
      {
        heading: "From Digital Mock-up to Ultra-Thin Porcelain",
        body: [
          "Before any physical tooth alteration takes place, patients experience a 3D trial smile—a physical resin mock-up placed non-invasively directly over their teeth. This allows you to evaluate speech, aesthetics, and smile dynamics in real time.",
          "Once perfected, our master ceramists craft handcrafted lithium disilicate or feldspathic porcelain veneers as thin as 0.2mm, requiring minimal to zero removal of healthy tooth structure."
        ]
      }
    ],
    quote: {
      text: "A truly luxurious smile should never announce itself as artificial; it should look like the smile you were always meant to have.",
      author: "Dr. Amit Kumar"
    },
    keyTakeaways: [
      "Custom 3D facial mapping ensures tailored symmetry with lip dynamics.",
      "Trial smile mock-ups allow full aesthetic preview before treatment begins.",
      "Minimal-prep porcelain veneers (0.2mm) preserve maximum natural enamel.",
      "Custom multi-layered ceramics mimic natural tooth translucency and light reflection."
    ]
  },
  {
    id: 2,
    title: "3D CBCT Guided Surgery: Why Precision Planning Maximizes Implant Longevity",
    excerpt: "Exploring the micron-level precision of computer-guided osteotomy and biocompatible titanium integration for durable, long-term tooth replacement.",
    image: "/images/blog/blog2.webp",
    category: "Implantology",
    author: "Dr. Michael Chang",
    authorRole: "Oral & Maxillofacial Implant Specialist",
    authorAvatar: "/images/doctor-amit-kumar.webp",
    date: "19 Jul 2026",
    readTime: "6 min read",
    tags: ["Implantology", "3D CBCT", "Guided Surgery", "Restorative"],
    introduction: "Dental implants represent the pinnacle of modern restorative science. With low-dose Cone Beam Computed Tomography (CBCT) and surgical guide fabrication, our surgeons place implants with sub-millimeter precision, supporting high clinical osseointegration rates documented in modern implant literature.",
    sections: [
      {
        heading: "Micron Precision with Computer-Guided Guides",
        body: [
          "Traditional freehand implant placement leaves room for minor angulation variances. In contrast, 3D computer-guided surgery utilizes virtual pre-planning software to pinpoint the exact depth, angulation, and bone density prior to incision.",
          "A custom 3D-printed surgical stent guides the osteotomy drill with robotic consistency, shielding surrounding nerves and sinus cavities."
        ],
        highlight: "Virtual 3D surgical planning reduces chair time by 50% and significantly reduces postoperative discomfort."
      },
      {
        heading: "Biocompatible Titanium & Zirconia Integration",
        body: [
          "We exclusively utilize Grade 4 cold-worked titanium and monolithic zirconia abutments with hydrophilic nanostructured surfaces. This accelerates osseointegration, forming a strong, durable biological integration with your jawbone.",
          "The result is a restoration that looks, chews, and feels indistinguishable from a healthy natural tooth."
        ]
      }
    ],
    quote: {
      text: "Precision implantology is about predictability: when biological health and digital engineering align, implants can provide durable service for decades with conscientious care.",
      author: "Dr. Michael Chang"
    },
    keyTakeaways: [
      "CBCT scans provide 3D cross-sectional views of bone volume and nerve pathways.",
      "CAD/CAM surgical stents guide highly accurate implant trajectory and depth.",
      "Minimally invasive flapless techniques ensure accelerated tissue recovery.",
      "Grade 4 biocompatible titanium promotes rapid bone osseointegration."
    ]
  },
  {
    id: 3,
    title: "The Invisible Revolution: Clear Aligners vs. Traditional Braces",
    excerpt: "Understanding the digital staging and comfort advantages of smart-track clear orthodontic aligners for adult smile transformation.",
    image: "/images/blog/blog3.webp",
    category: "Orthodontics",
    author: "Dr. Sarah Jenkins",
    authorRole: "Chief Orthodontist & Dentofacial Orthopedist",
    authorAvatar: "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?q=80&w=400&auto=format&fit=crop",
    date: "12 Jun 2026",
    readTime: "4 min read",
    tags: ["Orthodontics", "Clear Aligners", "Smile Staging", "Adult Dentistry"],
    introduction: "Orthodontic care has evolved far beyond metal brackets and painful wire adjustments. Clear aligner therapy combines medical-grade smart polymers with algorithmic force distribution to discretely straighten teeth with comfort and speed.",
    sections: [
      {
        heading: "How SmartTrack Material Drives Controlled Tooth Movement",
        body: [
          "Clear aligners are engineered from multi-layer polyurethane resins that deliver gentle, continuous orthodontic forces over a 7-to-10 day cycle per tray.",
          "Because aligners are removable, patients maintain immaculate oral hygiene without dietary restrictions, significantly lowering the risk of enamel demineralization during treatment."
        ],
        highlight: "Advanced 3D simulation maps each millimeter of movement before your first tray is ever manufactured."
      },
      {
        heading: "Predictable Outcomes for Complex Malocclusions",
        body: [
          "With specialized composite attachments and interproximal reduction (IPR) planning, aligners now treat deep bites, open bites, crossbites, and severe crowding just as effectively as fixed appliances."
        ]
      }
    ],
    quote: {
      text: "Straightening your teeth should seamlessly integrate into your professional life without drawing unwanted attention.",
      author: "Dr. Sarah Jenkins"
    },
    keyTakeaways: [
      "Virtually invisible aligners designed for professional and social discretion.",
      "Removable for effortless brushing, flossing, and unhindered dining.",
      "Custom 3D staging software predicts your final smile prior to treatment.",
      "Shorter clinic visits with fewer unexpected emergency appointments."
    ]
  },
  {
    id: 4,
    title: "Minimally Invasive Maxillofacial Surgery & Recovery",
    excerpt: "Advanced surgical techniques for orthognathic correction, wisdom tooth extractions, and rapid tissue healing with PRF therapy.",
    image: "/images/blog/blog4.webp",
    category: "Oral Surgery",
    author: "Dr. Michael Chang",
    authorRole: "Oral & Maxillofacial Surgeon",
    authorAvatar: "/images/doctor-amit-kumar.webp",
    date: "04 May 2026",
    readTime: "5 min read",
    tags: ["Oral Surgery", "Maxillofacial", "PRF Therapy", "Recovery"],
    introduction: "Modern oral surgery emphasizes tissue preservation and biological enhancement. By integrating Platelet-Rich Fibrin (PRF) and piezo-electric ultrasonic bone surgery, our patients experience expedited recovery times and minimal swelling.",
    sections: [
      {
        heading: "Ultrasonic Piezo Surgery vs. Mechanical Drills",
        body: [
          "Piezoelectric surgery utilizes micro-vibrational ultrasonic frequencies to cut mineralized bone while preserving fragile soft tissues, blood vessels, and nerves untouched.",
          "This selective cut feature drastically reduces bleeding, post-op edema, and thermal osteonecrosis."
        ]
      },
      {
        heading: "Biological Healing with Autologous PRF Therapy",
        body: [
          "By drawing a small vial of the patient's blood and spinning it in a centrifuge, we create a concentrated fibrin clot rich in natural growth factors and leukocytes.",
          "Placed into extraction sockets and surgical sites, PRF accelerates soft tissue closure and significantly eases post-surgical discomfort naturally."
        ],
        highlight: "PRF helps seal surgical sites biologically, promoting faster soft-tissue recovery and comfort."
      }
    ],
    keyTakeaways: [
      "Piezo-electric cutting prevents soft tissue and nerve injury.",
      "Autologous PRF therapy accelerates natural healing and bone regeneration.",
      "Comfort-focused extractions with twilight conscious sedation options.",
      "Reduced recovery downtime helps support a smoother return to everyday routines."
    ]
  },
  {
    id: 5,
    title: "Biomimetic Restorations: Preserving Natural Tooth Vitality",
    excerpt: "How microscopic adhesive dentistry and monolithic ceramic restorations eliminate the need for aggressive root canals and heavy grinding.",
    image: "/images/blog/blog5.webp",
    category: "Restorative",
    author: "Dr. Amit Kumar",
    authorRole: "Lead Aesthetic Prosthodontist & Founder",
    authorAvatar: "https://lh3.googleusercontent.com/aida-public/AB6AXuDjsF7fRecc_cpRYBxWO2uQqv6p5QiEK2qMKVen5ACqtO1EOb-RzirP3c2f40XbOSsurGlWYbyFcj1XzHMM1OOnIc6XHn2seIDn0Md_trhN2S-LX_IuS-1U1FlUX7Meoq7D_iUJM5j5HcPj0LC5aNeHyxqewceMim6JSE-TNleAq6DFd7uNO1cQpGhlTzDHwNpFqUpmhbimNJFjNbEhPBRYEiHEmbKx4ZlHBY0bqJ8_ZCmIWWS_uj0uc6JH06oCvYNAk24",
    date: "18 Apr 2026",
    readTime: "5 min read",
    tags: ["Restorative", "Biomimetic Dentistry", "Onlays", "Microscopic"],
    introduction: "Biomimetic dentistry is the philosophy of reconstructing damaged teeth using materials and techniques that replicate the natural biomechanics, flexibility, and elasticity of real tooth structure.",
    sections: [
      {
        heading: "Moving Beyond Destructive Full Crowns",
        body: [
          "Traditional full-coverage crowns sacrifice up to 70% of healthy peripheral tooth structure to fit a bulky cap. Biomimetic protocols replace only the decayed portion with ceramic inlays, onlays, and bonded veneers.",
          "Under high-powered surgical microscopes, our dentists preserve pulp vitality and seal dentin immediately against bacterial ingress."
        ],
        highlight: "Preserving natural tooth structure is the single most effective way to prevent future tooth loss and root canals."
      },
      {
        heading: "Advanced Stress-Reduced Direct Composites",
        body: [
          "Layered composite resins matched with dual-cure adhesives prevent polymerization shrinkage and micro-fractures, resulting in restorations that flex harmoniously with natural bite forces."
        ]
      }
    ],
    quote: {
      text: "Nature got it right the first time. Our job as modern dentists is to mimic nature, not replace it aggressively.",
      author: "Dr. Amit Kumar"
    },
    keyTakeaways: [
      "Preserves significantly more natural tooth structure compared to full-coverage crowns.",
      "Immediate dentin sealing substantially reduces post-operative sensitivity.",
      "High-power dental microscopy ensures micron-level marginal fit.",
      "Biomimetic ceramics closely replicate natural enamel elasticity and wear."
    ]
  },
  {
    id: 6,
    title: "Next-Gen Intraoral Scanning: No More Messy Impression Molds",
    excerpt: "Discover how high-speed optical scanning capture true-color digital impressions in under 60 seconds with sub-millimeter precision.",
    image: "/images/blog/blog6.webp",
    category: "Technology",
    author: "Dr. Sarah Jenkins",
    authorRole: "Chief Orthodontist & Dentofacial Orthopedist",
    authorAvatar: "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?q=80&w=400&auto=format&fit=crop",
    date: "02 Mar 2026",
    readTime: "4 min read",
    tags: ["Technology", "Intraoral Scanning", "Digital Impression", "CAD/CAM"],
    introduction: "The era of uncomfortable gag-inducing impression trays filled with cold alginate putty is officially over. Our clinic utilizes ultra-fast 3D intraoral optical scanners that render photorealistic models of your dentition in real time.",
    sections: [
      {
        heading: "Sub-Millimeter Optical Accuracy in 60 Seconds",
        body: [
          "Our intraoral scanning wand captures over 3,000 frames per second using structured light triangulation. It builds an exact color 3D digital model of your teeth, gums, and bite alignment instantly on our chairside monitors.",
          "This digital file is transmitted instantaneously to our CAD/CAM milling laboratory, eliminating shipping delays and material shrinkage errors."
        ],
        highlight: "Digital impressions minimize distortion, supporting highly accurate crowns and aligner fit with minimal chairside adjustments."
      }
    ],
    keyTakeaways: [
      "Comfortable, non-invasive digital optical scan that minimizes gag reflex.",
      "Sub-millimeter precision supports tight, durable restoration margins.",
      "Direct CAD/CAM milling integration drastically shortens turnaround times.",
      "Patients can view their 3D smile in true color and explore treatment options chairside."
    ]
  },
  {
    id: 7,
    title: "Accelerated Orthodontics: Modern Approaches to Efficient Smile Alignment",
    excerpt: "How photobiomodulation light therapy and micro-osteoperforations enable teeth to move safely and comfortably alongside modern aligners.",
    image: "https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=1200&auto=format&fit=crop",
    category: "Orthodontics",
    author: "Dr. Sarah Jenkins",
    authorRole: "Chief Orthodontist & Dentofacial Orthopedist",
    authorAvatar: "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?q=80&w=400&auto=format&fit=crop",
    date: "28 May 2026",
    readTime: "5 min read",
    tags: ["Orthodontics", "Accelerated Treatment", "Photobiomodulation", "Bite Correction"],
    introduction: "For working professionals and adults seeking smile alignment, traditional two-year timelines are often a major hurdle. With modern accelerated orthodontics, biological stimulation technologies can help shorten treatment durations for qualifying candidates under specialist supervision.",
    sections: [
      {
        heading: "The Science of High-Frequency Cellular Remodeling",
        body: [
          "Photobiomodulation uses gentle near-infrared light pulses to stimulate mitochondrial ATP production in surrounding alveolar bone cells.",
          "This enhances bone remodeling kinetics without increasing applied mechanical force, ensuring teeth glide smoothly with minimal soreness."
        ],
        highlight: "Accelerated cellular remodeling can safely optimize tray wear intervals under orthodontist guidance."
      },
      {
        heading: "Micro-Osteoperforations (MOPs) for Stubborn Rotations",
        body: [
          "In complex cases involving severely rotated premolars or impacted canines, micro-osteoperforations trigger localized cytokine expression.",
          "This temporary regional acceleratory phenomenon (RAP) unlocks stubborn tooth movement while preserving bone density."
        ]
      }
    ],
    quote: {
      text: "Accelerated orthodontics respects biology while delivering results in months rather than years.",
      author: "Dr. Sarah Jenkins"
    },
    keyTakeaways: [
      "Can reduce overall treatment intervals for suitable orthodontic cases.",
      "Photobiomodulation enhances natural cellular bone remodeling safely.",
      "Helps reduce orthodontic discomfort while prioritizing root and periodontal safety.",
      "Compatible with both clear aligners and lingual appliances."
    ]
  },
  {
    id: 9,
    title: "Orthodontic Retention: The Essential Guide to Maintaining Your Smile Alignment",
    excerpt: "Why teeth have biological memory and how modern bonded lingual wires combined with nocturnal Essix retainers help protect your orthodontic alignment.",
    image: "https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=1200&auto=format&fit=crop",
    category: "Orthodontics",
    author: "Dr. Amit Kumar",
    authorRole: "Lead Aesthetic Prosthodontist & Founder",
    authorAvatar: "https://lh3.googleusercontent.com/aida-public/AB6AXuDjsF7fRecc_cpRYBxWO2uQqv6p5QiEK2qMKVen5ACqtO1EOb-RzirP3c2f40XbOSsurGlWYbyFcj1XzHMM1OOnIc6XHn2seIDn0Md_trhN2S-LX_IuS-1U1FlUX7Meoq7D_iUJM5j5HcPj0LC5aNeHyxqewceMim6JSE-TNleAq6DFd7uNO1cQpGhlTzDHwNpFqUpmhbimNJFjNbEhPBRYEiHEmbKx4ZlHBY0bqJ8_ZCmIWWS_uj0uc6JH06oCvYNAk24",
    date: "08 Mar 2026",
    readTime: "4 min read",
    tags: ["Orthodontics", "Retainers", "Smile Preservation", "Oral Health"],
    introduction: "Completing active orthodontic treatment is an exciting milestone, but the true key to long-term success lies in the retention phase. Periodontal ligament fibers possess elasticity that can pull teeth back toward their original positions without proper post-care.",
    sections: [
      {
        heading: "The Dual-Retention Gold Standard",
        body: [
          "At Kush Dental, we employ a dual-retention protocol: a micro-thin bonded wire behind the lower anterior teeth, paired with a custom clear vacuum-formed retainer for nighttime wear.",
          "This dual barrier prevents both rotational relapse and gradual physiological mesial drift over decades."
        ],
        highlight: "Dual retention is engineered to help prevent relapse and preserve your smile alignment after active orthodontic treatment."
      },
      {
        heading: "Retainer Care and Digital Backup Archiving",
        body: [
          "With our digital intraoral scan archives, we retain 3D digital records of your finished smile indefinitely.",
          "If you ever misplace a retainer, a replacement can be 3D printed within 24 hours without retaking impressions."
        ]
      }
    ],
    quote: {
      text: "Retention is not an afterthought; it is the proactive step that protects your smile investment over the long term.",
      author: "Dr. Amit Kumar"
    },
    keyTakeaways: [
      "Dual retention (bonded + nighttime removable) provides the strongest clinical defense against relapse.",
      "Periodontal fibers require 9-12 months of stabilization to reorganize fully.",
      "Digital 3D file archiving allows instant replacement retainers on demand.",
      "Regular maintenance checks every 12 months help protect long-term alignment."
    ]
  }
];

export * from './clinic.ts';

