# Device brand options

Research checked 2 November 2026.

Added 70 assembly configurations using 65 component/product records. All 51 recognized purchasing profiles now have at least two compatible brands. Coverage includes existing brands; variants can offer different choices. Generic connection points and drawing notation are not invented fixtures.

## Designer workflow

Select a device in the workspace, open its product settings, filter by Brand, choose a Device product and apply. Changing brand clears a product belonging to another brand. Specifications and source links appear beside the selection.

New reference options are unpriced: Admin price needed appears in the chooser, line totals stay unknown and the estimate remains partial. Admin must quote exact components and complete installation scope. Unpriced source-only assemblies cannot become defaults. Existing prices, defaults, saved estimates, legend IDs/artwork, routing and height standards were preserved.

## Specification review

Compatibility retains type, rating, protection and mounting checks. Floor-outlet wording is normalized to floor-mounted to prevent substitution with wall products. Existing hold-up-button, service-meter and exhaust-fan-switch legends now have purchasing types; no AI class was introduced. Explicit single exhaust-fan receptacles are recognized as simplex outlets; generic fan connection points remain unmapped. Ratings are read from stored specifications, while negative warning clauses are excluded as evidence.

- Clipsal WSC227/2 and Standard 16F use AS/NZS Type I plugs. These are international references, not direct Philippine flat-pin replacements; check local acceptance and plug pattern.
- Hager and Legrand fan-switch references are isolators, not speed controllers. Confirm the required switching function, motor load and local box configuration.
- Panasonic Roma fan regulator is a 50 Hz reference. Confirm local frequency, motor compatibility and availability.
- Philips 200 mm DuraSlim means body diameter with a 185 mm cutout; LEDVANCE DN200 means a 200 mm cutout. Check the intended dimension.
- Philips/GE fluorescent tube sources are legacy DOE entries. Confirm availability and ballast compatibility; no LED substitution was assumed.
- Utility meters, alarm ecosystems and breaker/enclosure configurations require an exact local variant and system acceptance. A component reference is not a complete installation quotation.

## Coverage

| Device profile | Selectable brands |
| --- | --- |
| 1 x 40 watts fluorescent lamp | Firefly, GE, Philips |
| 2 x 40 watts fluorescent lamp | Firefly, GE, Philips |
| 200 mm LED recessed downlight | LEDVANCE, Philips |
| Bell/chime | Panasonic, Royu |
| CCTV camera | Dahua, Hikvision, TP-Link VIGI |
| CCTV camera (dome type) | Dahua, Hikvision, TP-Link VIGI |
| Circuit breaker, rating as indicated | ABB, Eaton, Schneider Electric |
| Conventional smoke detector | Hochiki, Horing Lih, System Sensor |
| Duplex 3-prong floor outlet | Omni, Royu |
| Duplex 3-prong power outlet | Omni, Panasonic, Royu |
| Duplex 3-prong power outlet with GFCI | Meiji, Royu |
| Duplex convenience outlet - normal power, white plate | Omni, Panasonic, Royu |
| Duplex convenience outlet, grounding type, 10 amps, 250 volt with modern plate cover | Omni, Panasonic |
| Duplex floor-mounted data outlet | Orbit, Royu |
| Electric service meter | Itron, Landis+Gyr |
| Enclosed air circuit breaker | ABB, Schneider Electric |
| Enclosed circuit breaker NEMA-3R | Eaton, Schneider Electric |
| Exhaust fan outlet, single, grounding type, 10 amps, 250 volt with modern plate cover | Clipsal, Panasonic |
| Exhaust fan switch | Hager, Legrand |
| Fan control switch | Legrand, Panasonic |
| Fire alarm bell | Goal Star, Horing Lih |
| Fire alarm bell and manual pull station | Goal Team, Horing Lih |
| Fire alarm control panel | Hochiki, Horing Lih |
| Hold-up button switch | Bosch, Honeywell |
| Horn with strobe light | Goal Team, Horing Lih |
| Keypad | Bosch, Dahua, Hikvision |
| Magnetic contact | Bosch, Hikvision |
| Magnetic door contact | Bosch, Hikvision |
| Manual pull station with horn and strobe | Goal Team, Horing Lih |
| Manual pull station with strobe light | Goal Team, Horing Lih |
| Manual pull station with strobelight and siren | Goal Team, Horing Lih |
| Motion detector | Bosch, Dahua, Hikvision |
| One gang device switch | Omni, Panasonic, Royu |
| Panelboard | Koten, Omni, Royu |
| Pull box | Fumaco, Orbit |
| Pull station | Goal Team, Hochiki, Horing Lih |
| Push button | Omni, Royu |
| Push button switch | Omni, Royu |
| Service meter | Itron, Landis+Gyr |
| Single data outlet | Alantek, Belden, CommScope, Panasonic, Royu |
| Single voice outlet | Omni, Panasonic, Royu |
| Smoke detector | Hochiki, Horing Lih, System Sensor |
| Smoke detector (new) | Hochiki, Horing Lih, System Sensor |
| Telephone outlet, modular type | Omni, Panasonic, Royu |
| Three gang device switch | Omni, Panasonic, Royu |
| Three way device switch | Omni, Panasonic, Royu |
| Troffer lights | Fumaco, Panasonic, Philips |
| Two gang device switch | Omni, Panasonic, Royu |
| Utility box | Fumaco, Royu |
| Vibration detector | Dahua, Daytech |
| Weatherproof type duplex convenience outlet, grounding type, 10 amps, 250 volt with modern plate cover | Clipsal, Panasonic |

## Evidence and verification

[Research manifest](catalog/device-brand-options-2026-11-02.json) records source URLs, models, specifications, shared components and review scope. The import preserves existing SKU prices and Admin edits. Rerunning the manifest creates zero products or assemblies.

- PASS: isolated browser review of Brand filtering, cleared stale selection, pending-price guidance and source disclosure. No project was changed.
- PASS: frontend production build and focused ESLint.
- PASS: 51/51 recognized purchasing profiles have two or more compatible brands.
- PASS: response-schema validation, explicit unpriced selection, wrong-type/rating rejection and preserved defaults/saved estimates.
- PASS: Admin component pricing refresh, verified inside a rolled-back transaction.
- PASS: idempotent import; no new price records or duplicate SKUs/assemblies.
- NOT TESTED: full live 2D/3D project workflow and physical product interchangeability. No test files were written.

Planning references require Designer/Admin review. They do not guarantee current stock, installation approval or permit-ready designs.
