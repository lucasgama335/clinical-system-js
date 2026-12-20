import mandibularFirstMolarUrl from '@/assets/models/odontogram/mandibular_first_molar.glb?url';
import mandibularFirstPremolarUrl from '@/assets/models/odontogram/mandibular_first_premolar.glb?url';
import mandibularLeftCanineUrl from '@/assets/models/odontogram/mandibular_left_canine.glb?url';
import mandibularLeftCentralIncisorUrl from '@/assets/models/odontogram/mandibular_left_central_incisor.glb?url';
import mandibularLeftLateralIncisorUrl from '@/assets/models/odontogram/mandibular_left_lateral_incisor.glb?url';
import mandibularLeftSecondPremolarUrl from '@/assets/models/odontogram/mandibular_left_second_premolar.glb?url';
import mandibularSecondMolarUrl from '@/assets/models/odontogram/mandibular_second_molar.glb?url';
import mandibularThirdMolarUrl from '@/assets/models/odontogram/mandibular_third_molar.glb?url';
import maxillaryCanineUrl from '@/assets/models/odontogram/maxillary_canine.glb?url';
import maxillaryFirstMolarUrl from '@/assets/models/odontogram/maxillary_first_molar.glb?url';
import maxillaryFirstPremolarUrl from '@/assets/models/odontogram/maxillary_first_premolar.glb?url';
import maxillaryLateralIncisorUrl from '@/assets/models/odontogram/maxillary_lateral_incisor.glb?url';
import maxillaryLeftCentralIncisorUrl from '@/assets/models/odontogram/maxillary_left_central_incisor.glb?url';
import maxillarySecondMolarUrl from '@/assets/models/odontogram/maxillary_second_molar.glb?url';
import maxillarySecondPremolarUrl from '@/assets/models/odontogram/maxillary_second_premolar.glb?url';
import maxillaryThirdMolarUrl from '@/assets/models/odontogram/maxillary_third_molar.glb?url';
import primaryLowerLeftCanineUrl from '@/assets/models/odontogram/primary_lower_left_canine_fdi_73.glb?url';
import primaryLowerLeftCentralIncisorUrl from '@/assets/models/odontogram/primary_lower_left_central_incisor_fdi_71.glb?url';
import primaryLowerLeftFirstMolarUrl from '@/assets/models/odontogram/primary_lower_left_first_molar_fdi_74.glb?url';
import primaryLowerLeftLateralIncisorUrl from '@/assets/models/odontogram/primary_lower_left_lateral_incisor_fdi_72.glb?url';
import primaryLowerLeftSecondMolarUrl from '@/assets/models/odontogram/primary_lower_left_second_molar_fdi_75.glb?url';
import primaryUpperLeftCanineUrl from '@/assets/models/odontogram/primary_upper_left_canine_fdi_63.glb?url';
import primaryUpperLeftCentralIncisorUrl from '@/assets/models/odontogram/primary_upper_left_central_incisor_fdi_61.glb?url';
import primaryUpperLeftFirstMolarUrl from '@/assets/models/odontogram/primary_upper_left_first_molar_fdi_64.glb?url';
import primaryUpperLeftLateralIncisorUrl from '@/assets/models/odontogram/primary_upper_left_lateral_incisor_fdi_62.glb?url';
import primaryUpperLeftSecondMolarUrl from '@/assets/models/odontogram/primary_upper_left_second_molar_fdi_65.glb?url';
import type { ToothModelKey } from './toothModelCatalog';

export const TOOTH_MODEL_URLS: Record<ToothModelKey, string> = {
    mandibular_first_molar: mandibularFirstMolarUrl,
    mandibular_first_premolar: mandibularFirstPremolarUrl,
    mandibular_left_canine: mandibularLeftCanineUrl,
    mandibular_left_central_incisor: mandibularLeftCentralIncisorUrl,
    mandibular_left_lateral_incisor: mandibularLeftLateralIncisorUrl,
    mandibular_left_second_premolar: mandibularLeftSecondPremolarUrl,
    mandibular_second_molar: mandibularSecondMolarUrl,
    mandibular_third_molar: mandibularThirdMolarUrl,
    maxillary_canine: maxillaryCanineUrl,
    maxillary_first_molar: maxillaryFirstMolarUrl,
    maxillary_first_premolar: maxillaryFirstPremolarUrl,
    maxillary_lateral_incisor: maxillaryLateralIncisorUrl,
    maxillary_left_central_incisor: maxillaryLeftCentralIncisorUrl,
    maxillary_second_molar: maxillarySecondMolarUrl,
    maxillary_second_premolar: maxillarySecondPremolarUrl,
    maxillary_third_molar: maxillaryThirdMolarUrl,
    primary_lower_left_canine_fdi_73: primaryLowerLeftCanineUrl,
    primary_lower_left_central_incisor_fdi_71: primaryLowerLeftCentralIncisorUrl,
    primary_lower_left_first_molar_fdi_74: primaryLowerLeftFirstMolarUrl,
    primary_lower_left_lateral_incisor_fdi_72: primaryLowerLeftLateralIncisorUrl,
    primary_lower_left_second_molar_fdi_75: primaryLowerLeftSecondMolarUrl,
    primary_upper_left_canine_fdi_63: primaryUpperLeftCanineUrl,
    primary_upper_left_central_incisor_fdi_61: primaryUpperLeftCentralIncisorUrl,
    primary_upper_left_first_molar_fdi_64: primaryUpperLeftFirstMolarUrl,
    primary_upper_left_lateral_incisor_fdi_62: primaryUpperLeftLateralIncisorUrl,
    primary_upper_left_second_molar_fdi_65: primaryUpperLeftSecondMolarUrl,
};
