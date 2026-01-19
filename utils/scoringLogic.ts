import { 
  JobDescription, 
  ExtractedCandidate, 
  ScoreBreakdown, 
  RankedCandidate,
  EDUCATION_WEIGHTS
} from "../types";

export const calculateScore = (
  candidate: ExtractedCandidate,
  jd: JobDescription
): ScoreBreakdown => {
  let mandatoryScore = 0;
  let optionalScore = 0;
  let missingMandatory = false;

  const candidateSkillsLower = candidate.skillsFound.map(s => s.toLowerCase().trim());

  jd.mandatorySkills.forEach(skill => {
    const sLower = skill.toLowerCase().trim();
    if (!sLower) return;
    
    const found = candidateSkillsLower.some(cs => 
      cs === sLower || cs.includes(sLower) || sLower.includes(cs)
    );
    
    if (found) {
      mandatoryScore += 20;
    } else {
      missingMandatory = true;
    }
  });

  jd.optionalSkills.forEach(skill => {
    const sLower = skill.toLowerCase().trim();
    if (!sLower) return;

    const found = candidateSkillsLower.some(cs => 
      cs === sLower || cs.includes(sLower) || sLower.includes(cs)
    );
    
    if (found) {
      optionalScore += 10;
    }
  });

  const expScore = Math.min(candidate.experienceYears * 5, 50);

  const targetWeight = EDUCATION_WEIGHTS[jd.educationLevel] || 0;
  const candidateWeight = EDUCATION_WEIGHTS[candidate.education] || 0;
  let eduScore = 0;
  if (candidateWeight >= targetWeight && targetWeight > 0) {
    eduScore = 20;
  } else if (candidateWeight > 0) {
    eduScore = 5;
  }

  let certScore = 0;
  const candidateCertsLower = candidate.certificationsFound.map(c => c.toLowerCase().trim());
  jd.certifications.forEach(cert => {
    const cLower = cert.toLowerCase().trim();
    if (!cLower) return;

    if (candidateCertsLower.some(cc => cc.includes(cLower) || cLower.includes(cc))) {
      certScore += 15;
    }
  });

  const total = mandatoryScore + optionalScore + expScore + eduScore + certScore;

  return {
    mandatorySkillsScore: mandatoryScore,
    optionalSkillsScore: optionalScore,
    experienceScore: expScore,
    educationScore: eduScore,
    certificationScore: certScore,
    totalScore: total,
    isQualified: !missingMandatory
  };
};

export const rankCandidates = (
  candidates: ExtractedCandidate[],
  jd: JobDescription
): RankedCandidate[] => {
  return candidates
    .map(c => ({
      ...c,
      score: calculateScore(c, jd)
    }))
    .sort((a, b) => {
      if (a.score.isQualified && !b.score.isQualified) return -1;
      if (!a.score.isQualified && b.score.isQualified) return 1;
      return b.score.totalScore - a.score.totalScore;
    });
};