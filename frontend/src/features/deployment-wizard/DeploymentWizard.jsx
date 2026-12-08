import React from 'react';
import { WizardProvider, useWizard } from './WizardContext';
import WizardShell from './components/WizardShell';
import RepositorySelectStep from './components/RepositorySelectStep';
import BranchAndRootStep from './components/BranchAndRootStep';
import BuildSettingsStep from './components/BuildSettingsStep';

function WizardContent() {
  const { state } = useWizard();

  let canContinue = false;
  let continueHint = '';

  if (state.currentStep === 1) {
    canContinue = Boolean(state.selectedRepo);
    if (!canContinue) continueHint = 'Select a repository to continue';
  } else if (state.currentStep === 2) {
    canContinue = Boolean(state.selectedRepo && state.selectedRootDirectory);
  } else if (state.currentStep === 3) {
    const validOutput = !state.outputDirectory.includes('..');
    const validBuild =
      state.framework === 'static' ||
      state.framework === 'custom' ||
      Boolean(state.buildCommand.trim());
    canContinue = validOutput && validBuild;
  }

  return (
    <WizardShell canContinue={canContinue} continueHint={continueHint}>
      {state.currentStep === 1 && <RepositorySelectStep />}
      {state.currentStep === 2 && <BranchAndRootStep />}
      {state.currentStep === 3 && <BuildSettingsStep />}
    </WizardShell>
  );
}

export default function DeploymentWizard() {
  return (
    <WizardProvider>
      <WizardContent />
    </WizardProvider>
  );
}
