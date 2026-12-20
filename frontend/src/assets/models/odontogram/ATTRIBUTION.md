# Modelos 3D do odontograma

Modelos 3D de dentes © **University of Dundee, School of Dentistry**, licenciados sob
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

Fontes originais no Sketchfab:

- [Dundee Tooth Morphology](https://sketchfab.com/DundeeDental/collections/dundee-tooth-morphology-574c456663334fe89c78503a975dc946)
  — 16 tipos de dentes permanentes (maxilares e mandibulares, terceiros molares incluídos).
- [Primary Dentition](https://sketchfab.com/DundeeDental/collections/primary-dentition-bc922887f72d4f1e85cb540dfb8cf040)
  — 10 dentes decíduos (FDI 61–65 e 71–75 do lado esquerdo; os direitos são espelhados em tempo de execução).

Os arquivos `*.glb` desta pasta são adaptações dos modelos originais distribuídos publicamente por
`sameralseedbth-Dental/dental-3d-models` (mesmos modelos Dundee, CC BY 4.0). Alterações realizadas:

- transformações de nó aplicadas e malha consolidada em um único mesh por dente;
- compressão Draco removida, texturas e materiais originais removidos (a cor é aplicada por shader);
- geometria centralizada, altura normalizada em 1 unidade e orientação anatômica padronizada
  (oclusal em +Y, vestibular em +Z, distal em +X; dentes superiores espelhados em Y para manter o
  mesmo referencial);
- numeração FDI mantida apenas no nome dos arquivos/sistema, sem qualquer vínculo com dados de pacientes.

Os modelos são representações educacionais de escultura e não constituem diagnóstico nem anatomia
validada para uso clínico. A atribuição visível no aplicativo acompanha a visualização 3D.
