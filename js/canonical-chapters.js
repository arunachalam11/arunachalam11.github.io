(function () {
  const App = window.AdminApp;

  function core(items) {
    return items.map(([slug, name], idx) => ({
      unitSlug: 'core-curriculum',
      unitTitle: 'Core Chapters',
      unitPosition: 1,
      slug,
      name,
      position: idx + 1,
    }));
  }

  App.CANONICAL_CHAPTERS = {
    anatomy: core([
      ['general-anatomy', 'General Anatomy'],
      ['upper-limb', 'Upper Limb'],
      ['lower-limb', 'Lower Limb'],
      ['thorax', 'Thorax'],
      ['abdomen-pelvis-and-perineum', 'Abdomen, Pelvis and Perineum'],
      ['head-and-neck', 'Head and Neck'],
      ['neuroanatomy', 'Neuroanatomy'],
      ['embryology', 'Embryology'],
      ['histology-and-genetics', 'Histology and Genetics'],
    ]),
    physiology: core([
      ['general-physiology', 'General Physiology'],
      ['blood-and-immunity', 'Blood and Immunity'],
      ['nerve-and-muscle-physiology', 'Nerve and Muscle Physiology'],
      ['cardiovascular-system', 'Cardiovascular System'],
      ['respiratory-system', 'Respiratory System'],
      ['renal-system', 'Renal System'],
      ['gastrointestinal-system', 'Gastrointestinal System'],
      ['endocrine-and-reproductive-physiology', 'Endocrine and Reproductive Physiology'],
      ['central-nervous-system-and-special-senses', 'Central Nervous System and Special Senses'],
    ]),
    biochemistry: core([
      ['biomolecules-and-enzymes', 'Biomolecules and Enzymes'],
      ['carbohydrate-metabolism', 'Carbohydrate Metabolism'],
      ['lipid-metabolism', 'Lipid Metabolism'],
      ['protein-and-amino-acid-metabolism', 'Protein and Amino Acid Metabolism'],
      ['nucleotide-metabolism', 'Nucleotide Metabolism'],
      ['molecular-biology-and-genetics', 'Molecular Biology and Genetics'],
      ['vitamins-minerals-and-nutrition', 'Vitamins, Minerals and Nutrition'],
      ['biological-oxidation-and-metabolic-integration', 'Biological Oxidation and Metabolic Integration'],
      ['clinical-biochemistry-and-metabolic-disorders', 'Clinical Biochemistry and Metabolic Disorders'],
    ]),
    pathology: core([
      ['general-pathology', 'General Pathology'],
      ['inflammation-and-repair', 'Inflammation and Repair'],
      ['immunopathology-and-genetic-disorders', 'Immunopathology and Genetic Disorders'],
      ['neoplasia', 'Neoplasia'],
      ['hematology', 'Hematology'],
      ['cardiovascular-and-respiratory-pathology', 'Cardiovascular and Respiratory Pathology'],
      ['gastrointestinal-and-hepatobiliary-pathology', 'Gastrointestinal and Hepatobiliary Pathology'],
      ['renal-and-genitourinary-pathology', 'Renal and Genitourinary Pathology'],
      ['endocrine-and-reproductive-pathology', 'Endocrine and Reproductive Pathology'],
      ['cns-bone-soft-tissue-and-skin-pathology', 'CNS, Bone, Soft Tissue and Skin Pathology'],
    ]),
    pharmacology: core([
      ['general-pharmacology', 'General Pharmacology'],
      ['autonomic-nervous-system', 'Autonomic Nervous System'],
      ['autacoids-and-anti-inflammatory-drugs', 'Autacoids and Anti-inflammatory Drugs'],
      ['cardiovascular-and-renal-pharmacology', 'Cardiovascular and Renal Pharmacology'],
      ['central-nervous-system-pharmacology', 'Central Nervous System Pharmacology'],
      ['respiratory-and-gastrointestinal-pharmacology', 'Respiratory and Gastrointestinal Pharmacology'],
      ['endocrine-pharmacology', 'Endocrine Pharmacology'],
      ['drugs-acting-on-blood', 'Drugs Acting on Blood'],
      ['antimicrobial-drugs', 'Antimicrobial Drugs'],
      ['anticancer-drugs-and-immunopharmacology', 'Anticancer Drugs and Immunopharmacology'],
      ['toxicology-and-miscellaneous-drugs', 'Toxicology and Miscellaneous Drugs'],
    ]),
    microbiology: core([
      ['general-microbiology', 'General Microbiology'],
      ['immunology', 'Immunology'],
      ['bacteriology', 'Bacteriology'],
      ['virology', 'Virology'],
      ['mycology', 'Mycology'],
      ['parasitology', 'Parasitology'],
      ['systemic-and-clinical-microbiology', 'Systemic and Clinical Microbiology'],
      ['sterilization-infection-control-and-antimicrobial-resistance', 'Sterilization, Infection Control and Antimicrobial Resistance'],
    ]),
    'forensic-medicine': core([
      ['medical-jurisprudence-and-ethics', 'Medical Jurisprudence and Ethics'],
      ['identification', 'Identification'],
      ['thanatology-and-postmortem-changes', 'Thanatology and Postmortem Changes'],
      ['mechanical-and-regional-injuries', 'Mechanical and Regional Injuries'],
      ['asphyxial-deaths', 'Asphyxial Deaths'],
      ['thermal-and-electrical-injuries', 'Thermal and Electrical Injuries'],
      ['sexual-and-reproductive-forensics', 'Sexual and Reproductive Forensics'],
      ['forensic-psychiatry-and-laboratory-evidence', 'Forensic Psychiatry and Laboratory Evidence'],
      ['toxicology', 'Toxicology'],
    ]),
    'community-medicine': core([
      ['concepts-of-health-and-disease', 'Concepts of Health and Disease'],
      ['epidemiology-and-screening', 'Epidemiology and Screening'],
      ['biostatistics-and-research-methodology', 'Biostatistics and Research Methodology'],
      ['communicable-diseases', 'Communicable Diseases'],
      ['non-communicable-diseases', 'Non-Communicable Diseases'],
      ['national-health-programmes', 'National Health Programmes'],
      ['immunization-and-cold-chain', 'Immunization and Cold Chain'],
      ['nutrition', 'Nutrition'],
      ['environmental-and-occupational-health', 'Environmental and Occupational Health'],
      ['demography-and-family-planning', 'Demography and Family Planning'],
      ['maternal-and-child-health', 'Maternal and Child Health'],
      ['health-planning-management-and-healthcare-delivery', 'Health Planning, Management and Healthcare Delivery'],
    ]),
    medicine: core([
      ['cardiology', 'Cardiology'],
      ['respiratory-medicine', 'Respiratory Medicine'],
      ['gastroenterology', 'Gastroenterology'],
      ['hepatology', 'Hepatology'],
      ['nephrology', 'Nephrology'],
      ['neurology', 'Neurology'],
      ['endocrinology-and-diabetes', 'Endocrinology and Diabetes'],
      ['hematology', 'Hematology'],
      ['rheumatology-and-immunology', 'Rheumatology and Immunology'],
      ['infectious-and-tropical-diseases', 'Infectious and Tropical Diseases'],
      ['medical-oncology', 'Medical Oncology'],
      ['fluid-electrolyte-and-acid-base-disorders', 'Fluid, Electrolyte and Acid–Base Disorders'],
      ['emergency-medicine-and-critical-care', 'Emergency Medicine and Critical Care'],
      ['nutrition-toxicology-and-miscellaneous-medicine', 'Nutrition, Toxicology and Miscellaneous Medicine'],
    ]),
    surgery: core([
      ['general-surgical-principles', 'General Surgical Principles'],
      ['trauma-shock-and-burns', 'Trauma, Shock and Burns'],
      ['surgical-oncology', 'Surgical Oncology'],
      ['thyroid-parathyroid-and-adrenal-surgery', 'Thyroid, Parathyroid and Adrenal Surgery'],
      ['breast', 'Breast'],
      ['esophagus-stomach-and-duodenum', 'Esophagus, Stomach and Duodenum'],
      ['small-intestine-and-appendix', 'Small Intestine and Appendix'],
      ['colon-rectum-and-anal-canal', 'Colon, Rectum and Anal Canal'],
      ['liver-biliary-tract-pancreas-and-spleen', 'Liver, Biliary Tract, Pancreas and Spleen'],
      ['hernia-and-abdominal-wall', 'Hernia and Abdominal Wall'],
      ['urology', 'Urology'],
      ['vascular-and-cardiothoracic-surgery', 'Vascular and Cardiothoracic Surgery'],
      ['neurosurgery-and-pediatric-surgery', 'Neurosurgery and Pediatric Surgery'],
      ['surgical-instruments-and-advanced-surgical-techniques', 'Surgical Instruments and Advanced Surgical Techniques'],
    ]),
    obgyn: [
      ...[
        ['normal-pregnancy-and-antenatal-care', 'Normal Pregnancy and Antenatal Care'],
        ['early-pregnancy-complications', 'Early Pregnancy Complications'],
        ['fetal-medicine-and-prenatal-diagnosis', 'Fetal Medicine and Prenatal Diagnosis'],
        ['medical-disorders-in-pregnancy', 'Medical Disorders in Pregnancy'],
        ['obstetric-complications', 'Obstetric Complications'],
        ['normal-and-abnormal-labour', 'Normal and Abnormal Labour'],
        ['operative-obstetrics', 'Operative Obstetrics'],
        ['puerperium-and-postpartum-complications', 'Puerperium and Postpartum Complications'],
      ].map(([slug, name], idx) => ({
        unitSlug: 'obstetrics',
        unitTitle: 'Obstetrics',
        unitPosition: 1,
        slug,
        name,
        position: idx + 1,
      })),
      ...[
        ['reproductive-physiology-and-menstrual-disorders', 'Reproductive Physiology and Menstrual Disorders'],
        ['infertility-and-assisted-reproduction', 'Infertility and Assisted Reproduction'],
        ['contraception-and-sterilization', 'Contraception and Sterilization'],
        ['benign-gynaecological-disorders', 'Benign Gynaecological Disorders'],
        ['genital-tract-infections', 'Genital Tract Infections'],
        ['gynaecological-oncology', 'Gynaecological Oncology'],
        ['urogynaecology-and-pelvic-organ-prolapse', 'Urogynaecology and Pelvic Organ Prolapse'],
        ['menopause-and-hrt', 'Menopause and HRT'],
      ].map(([slug, name], idx) => ({
        unitSlug: 'gynaecology',
        unitTitle: 'Gynaecology',
        unitPosition: 2,
        slug,
        name,
        position: idx + 9,
      })),
    ],
    pediatrics: core([
      ['growth-and-development', 'Growth and Development'],
      ['nutrition-and-malnutrition', 'Nutrition and Malnutrition'],
      ['neonatology', 'Neonatology'],
      ['immunization-and-infectious-diseases', 'Immunization and Infectious Diseases'],
      ['pediatric-cardiology-and-respiratory-disorders', 'Pediatric Cardiology and Respiratory Disorders'],
      ['pediatric-gastroenterology-and-nephrology', 'Pediatric Gastroenterology and Nephrology'],
      ['pediatric-neurology', 'Pediatric Neurology'],
      ['pediatric-endocrinology-and-metabolic-disorders', 'Pediatric Endocrinology and Metabolic Disorders'],
      ['pediatric-hematology-and-oncology', 'Pediatric Hematology and Oncology'],
      ['genetics-and-immunological-disorders', 'Genetics and Immunological Disorders'],
      ['pediatric-emergencies-and-social-paediatrics', 'Pediatric Emergencies and Social Paediatrics'],
    ]),
    ophthalmology: core([
      ['general-ophthalmology-optics-and-refraction', 'General Ophthalmology, Optics and Refraction'],
      ['eyelids-lacrimal-apparatus-and-orbit', 'Eyelids, Lacrimal Apparatus and Orbit'],
      ['conjunctiva-cornea-and-sclera', 'Conjunctiva, Cornea and Sclera'],
      ['uvea-and-uveitis', 'Uvea and Uveitis'],
      ['lens-and-cataract', 'Lens and Cataract'],
      ['glaucoma', 'Glaucoma'],
      ['retina-and-vitreous', 'Retina and Vitreous'],
      ['neuro-ophthalmology', 'Neuro-Ophthalmology'],
      ['strabismus-and-amblyopia', 'Strabismus and Amblyopia'],
      ['ocular-trauma-and-systemic-diseases', 'Ocular Trauma and Systemic Diseases'],
      ['community-ophthalmology-and-instruments', 'Community Ophthalmology and Instruments'],
    ]),
    ent: core([
      ['ear-and-hearing-disorders', 'Ear and Hearing Disorders'],
      ['audiology-and-hearing-rehabilitation', 'Audiology and Hearing Rehabilitation'],
      ['vestibular-disorders-and-facial-nerve', 'Vestibular Disorders and Facial Nerve'],
      ['nose-and-paranasal-sinuses', 'Nose and Paranasal Sinuses'],
      ['pharynx-tonsils-and-adenoids', 'Pharynx, Tonsils and Adenoids'],
      ['larynx-and-airway-disorders', 'Larynx and Airway Disorders'],
      ['head-and-neck-tumours', 'Head and Neck Tumours'],
      ['salivary-glands', 'Salivary Glands'],
      ['ent-instruments-and-procedures', 'ENT Instruments and Procedures'],
    ]),
    orthopedics: core([
      ['general-orthopaedics-and-fracture-healing', 'General Orthopaedics and Fracture Healing'],
      ['upper-limb-injuries', 'Upper Limb Injuries'],
      ['lower-limb-and-pelvic-injuries', 'Lower Limb and Pelvic Injuries'],
      ['spine-and-peripheral-nerve-injuries', 'Spine and Peripheral Nerve Injuries'],
      ['bone-and-joint-infections', 'Bone and Joint Infections'],
      ['bone-tumours', 'Bone Tumours'],
      ['metabolic-bone-diseases', 'Metabolic Bone Diseases'],
      ['pediatric-orthopaedics', 'Pediatric Orthopaedics'],
      ['joint-disorders', 'Joint Disorders'],
      ['orthopaedic-instruments-and-rehabilitation', 'Orthopaedic Instruments and Rehabilitation'],
    ]),
    dermatology: core([
      ['general-dermatology', 'General Dermatology'],
      ['skin-infections-and-infestations', 'Skin Infections and Infestations'],
      ['leprosy-and-sexually-transmitted-infections', 'Leprosy and Sexually Transmitted Infections'],
      ['eczema-and-papulosquamous-disorders', 'Eczema and Papulosquamous Disorders'],
      ['vesiculobullous-disorders', 'Vesiculobullous Disorders'],
      ['pigmentary-disorders', 'Pigmentary Disorders'],
      ['hair-nail-and-appendage-disorders', 'Hair, Nail and Appendage Disorders'],
      ['immunological-and-drug-induced-skin-disorders', 'Immunological and Drug-Induced Skin Disorders'],
      ['skin-tumours-and-genodermatoses', 'Skin Tumours and Genodermatoses'],
      ['dermatological-therapeutics', 'Dermatological Therapeutics'],
    ]),
    psychiatry: core([
      ['general-psychiatry-and-psychopathology', 'General Psychiatry and Psychopathology'],
      ['schizophrenia-and-psychotic-disorders', 'Schizophrenia and Psychotic Disorders'],
      ['mood-disorders', 'Mood Disorders'],
      ['anxiety-ocd-and-stress-related-disorders', 'Anxiety, OCD and Stress-Related Disorders'],
      ['personality-and-behavioural-disorders', 'Personality and Behavioural Disorders'],
      ['substance-use-disorders', 'Substance Use Disorders'],
      ['child-and-adolescent-psychiatry', 'Child and Adolescent Psychiatry'],
      ['neurocognitive-disorders', 'Neurocognitive Disorders'],
      ['sleep-eating-and-sexual-disorders', 'Sleep, Eating and Sexual Disorders'],
      ['psychiatric-treatment-emergencies-and-legislation', 'Psychiatric Treatment, Emergencies and Legislation'],
    ]),
    anesthesia: core([
      ['preanaesthetic-assessment', 'Preanaesthetic Assessment'],
      ['general-anaesthesia-and-anaesthetic-pharmacology', 'General Anaesthesia and Anaesthetic Pharmacology'],
      ['airway-management-and-instruments', 'Airway Management and Instruments'],
      ['anaesthesia-workstation-and-breathing-circuits', 'Anaesthesia Workstation and Breathing Circuits'],
      ['anaesthesia-monitoring', 'Anaesthesia Monitoring'],
      ['regional-anaesthesia-and-nerve-blocks', 'Regional Anaesthesia and Nerve Blocks'],
      ['local-anaesthetics-and-toxicity', 'Local Anaesthetics and Toxicity'],
      ['oxygen-therapy-and-mechanical-ventilation', 'Oxygen Therapy and Mechanical Ventilation'],
      ['bls-and-acls', 'BLS and ACLS'],
      ['pain-management-and-postoperative-care', 'Pain Management and Postoperative Care'],
      ['intensive-care-and-anaesthetic-emergencies', 'Intensive Care and Anaesthetic Emergencies'],
    ]),
    radiology: core([
      ['imaging-modalities-and-radiation-physics', 'Imaging Modalities and Radiation Physics'],
      ['chest-and-cardiovascular-imaging', 'Chest and Cardiovascular Imaging'],
      ['abdominal-and-gastrointestinal-imaging', 'Abdominal and Gastrointestinal Imaging'],
      ['genitourinary-imaging', 'Genitourinary Imaging'],
      ['neuroradiology-and-head-and-neck-imaging', 'Neuroradiology and Head and Neck Imaging'],
      ['musculoskeletal-imaging', 'Musculoskeletal Imaging'],
      ['breast-obstetric-and-gynaecological-imaging', 'Breast, Obstetric and Gynaecological Imaging'],
      ['pediatric-and-emergency-imaging', 'Pediatric and Emergency Imaging'],
      ['interventional-radiology-and-nuclear-medicine', 'Interventional Radiology and Nuclear Medicine'],
      ['radiation-protection-and-radiotherapy', 'Radiation Protection and Radiotherapy'],
    ]),
  };

  App.syncCanonicalChapters = async function (targetSubjectSlugOrNull, onProgress) {
    const sb = App.ensureClient();
    await App.loadTaxonomy(true);

    const targets = targetSubjectSlugOrNull
      ? App.CANONICAL_SUBJECTS.filter((s) => s.slug === targetSubjectSlugOrNull)
      : App.CANONICAL_SUBJECTS;

    if (!targets.length) throw new Error('No matching canonical subjects to sync.');

    const [unitsRes, chapsRes] = await Promise.all([
      sb.from('units').select('*'),
      sb.from('chapters').select('*'),
    ]);
    if (unitsRes.error) throw unitsRes.error;
    if (chapsRes.error) throw chapsRes.error;

    const existingUnits = unitsRes.data || [];
    const existingChaps = chapsRes.data || [];

    let unitsCreated = 0;
    let chaptersCreated = 0;
    let chaptersUpdated = 0;

    for (let sIdx = 0; sIdx < targets.length; sIdx++) {
      const canon = targets[sIdx];
      if (typeof onProgress === 'function') {
        onProgress(`Syncing ${canon.name} (${sIdx + 1}/${targets.length})...`);
      }
      const subjRow = await App.ensureCanonicalSubjectInDb(canon);
      const specs = App.CANONICAL_CHAPTERS[canon.slug] || [];
      const unitMap = new Map();

      // 1. Ensure required units exist for this subject
      const uniqueUnits = [];
      for (const sp of specs) {
        if (!uniqueUnits.some((u) => u.unitSlug === sp.unitSlug)) {
          uniqueUnits.push({
            unitSlug: sp.unitSlug,
            unitTitle: sp.unitTitle,
            unitPosition: sp.unitPosition,
          });
        }
      }

      for (const uSpec of uniqueUnits) {
        let foundUnit = existingUnits.find(
          (u) => u.subject_id === subjRow.id && String(u.slug || '').toLowerCase() === uSpec.unitSlug,
        );
        if (!foundUnit) {
          const ins = await sb
            .from('units')
            .insert({
              subject_id: subjRow.id,
              slug: uSpec.unitSlug,
              title: uSpec.unitTitle,
              description:
                uSpec.unitSlug === 'obstetrics' || uSpec.unitSlug === 'gynaecology'
                  ? `${uSpec.unitTitle} chapter syllabus`
                  : 'Complete NEET PG subject chapters',
              position: uSpec.unitPosition,
              sequential_lock: false,
              is_published: true,
            })
            .select();
          if (ins.error) throw ins.error;
          foundUnit = ins.data && ins.data[0];
          if (foundUnit) {
            existingUnits.push(foundUnit);
            unitsCreated++;
          }
        }
        if (foundUnit) unitMap.set(uSpec.unitSlug, foundUnit.id);
      }

      // 2. Ensure all chapters exist cleanly under (subject_id, unit_id)
      const subjChaps = existingChaps.filter((c) => c.subject_id === subjRow.id);
      for (const sp of specs) {
        const unitId = unitMap.get(sp.unitSlug) || null;
        const prefixedSlug = `${canon.slug}-${sp.slug}`;
        const normName = App.slugify(sp.name);
        const existing = subjChaps.find((c) => {
          const cs = String(c.slug || '').toLowerCase();
          return (
            cs === sp.slug ||
            cs === prefixedSlug ||
            App.slugify(c.name || '') === normName
          );
        });

        if (existing) {
          const patch = {};
          if (!existing.unit_id && unitId) patch.unit_id = unitId;
          if (existing.position !== sp.position) patch.position = sp.position;
          if (!existing.is_published) patch.is_published = true;
          if (Object.keys(patch).length > 0) {
            const upd = await sb.from('chapters').update(patch).eq('id', existing.id);
            if (!upd.error) chaptersUpdated++;
          }
          continue;
        }

        const baseRow = {
          subject_id: subjRow.id,
          unit_id: unitId,
          slug: sp.slug,
          name: sp.name,
          description: '',
          position: sp.position,
          is_published: true,
        };
        let ins = await sb.from('chapters').insert(baseRow).select();
        if (ins.error && /23505|unique|duplicate/i.test(ins.error.message || '')) {
          ins = await sb
            .from('chapters')
            .insert({ ...baseRow, slug: prefixedSlug })
            .select();
        }
        if (ins.error && /unit_id|description|is_published/i.test(ins.error.message || '')) {
          ins = await sb
            .from('chapters')
            .insert({
              subject_id: subjRow.id,
              slug: sp.slug,
              name: sp.name,
              position: sp.position,
            })
            .select();
        }
        if (ins.error) throw ins.error;
        if (ins.data && ins.data[0]) {
          existingChaps.push(ins.data[0]);
          subjChaps.push(ins.data[0]);
          chaptersCreated++;
        }
      }
    }

    await App.loadTaxonomy(true);
    return {
      subjectsProcessed: targets.length,
      unitsCreated,
      chaptersCreated,
      chaptersUpdated,
    };
  };
})();
