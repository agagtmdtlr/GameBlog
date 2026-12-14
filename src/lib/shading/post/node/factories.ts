import type { PassFactory, StandalonePassValues } from '../passList';
import type { PassModuleName } from '../passes/modules';
import { createFilmLookNode } from './passes/filmLook';
import { createLensDistortionNode } from './passes/lensDistortion';
import { createRetroNode } from './passes/retro';
import { createWetLensNode } from './passes/wetLens';
import type { NodeScreenPass } from './types';

/** `standalonePassFactories`의 TSL판: 튜닝 값만으로 만드는 모듈. 아직 없는 모듈은 단계 6b에서 더한다 */
export function standaloneNodePassFactories(values: StandalonePassValues): Partial<Record<PassModuleName, PassFactory<NodeScreenPass>>> {
  const factories: Partial<Record<PassModuleName, PassFactory<NodeScreenPass>>> = {};
  const { lensDistortion, wetLens, filmLook, retro } = values;
  if (lensDistortion) factories.lensDistortion = () => createLensDistortionNode(lensDistortion);
  if (wetLens) factories.wetLens = () => createWetLensNode(wetLens);
  if (retro) factories.retro = () => createRetroNode(retro);
  if (filmLook) factories.filmLook = () => createFilmLookNode(filmLook);
  return factories;
}
