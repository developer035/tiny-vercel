import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { WizardProvider, useWizard } from './WizardContext';
import WizardShell from './components/WizardShell';
import RepositorySelectStep from './components/RepositorySelectStep';
import BranchAndRootStep from './components/BranchAndRootStep';
import BuildSettingsStep from './components/BuildSettingsStep';
import EnvVarsStep from './components/EnvVarsStep';
import NameAndSubdomainStep from './components/NameAndSubdomainStep';
import ReviewAndCreateStep from './components/ReviewAndCreateStep';
import { useApi } from '../../hooks/useApi';
import { useUnsavedChangesWarning } from '../../hooks/useUnsavedChangesWarning';
import {
  SUBDOMAIN_REGEX,
  buildStep5AvailabilityKey,
  canProceedFromStep5,
  validateWizardEnvScopes,
} from './wizardState';

function serializeWizardEnvPayload(envVars = {}) {
  const formatScope = (rows = []) =>
    rows.map((item) => ({
      key: String(item.key || '').trim(),
      kind: item.kind === 'SECURE' ? 'SECURE' : 'CONFIG',
      value: String(item.value ?? ''),
      keepExisting: false,
    }));

  return {
    PRODUCTION: formatScope(envVars.PRODUCTION),
    PREVIEW: formatScope(envVars.PREVIEW),
    DEPLOYMENT: formatScope(envVars.DEPLOYMENT),
  };
}

function WizardContent() {
  const { state, dispatch } = useWizard();
  const api = useApi();
  const navigate = useNavigate();

  const [submittingMode, setSubmittingMode] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const [partialCreatedProject, setPartialCreatedProject] = useState(null);

  const hasUnsavedWizardChanges = Boolean(state.selectedRepo) && !partialCreatedProject?.id;
  const { allowNextNavigation } = useUnsavedChangesWarning(
    hasUnsavedWizardChanges,
    'Changes made will not be saved. Leave project setup?'
  );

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
  } else if (state.currentStep === 4) {
    const envError = validateWizardEnvScopes(state.envVars);
    canContinue = !envError;
    if (envError) continueHint = envError;
  } else if (state.currentStep === 5) {
    const trimmedName = String(state.projectName || '').trim();
    const trimmedSubDomain = String(state.subDomain || '').trim().toLowerCase();
    const expectedKey = buildStep5AvailabilityKey(trimmedName, trimmedSubDomain);
    const avail = state.step5Availability || {};

    canContinue = canProceedFromStep5(state);
    if (!trimmedName) {
      continueHint = 'Enter a project name';
    } else if (!SUBDOMAIN_REGEX.test(trimmedSubDomain)) {
      continueHint = 'Enter a valid 3-63 character lowercase subdomain slug';
    } else if (avail.checking || avail.checkedKey !== expectedKey) {
      continueHint = 'Checking availability...';
    } else if (avail.nameAvailable === false) {
      continueHint = avail.nameReason || 'Project name unavailable';
    } else if (avail.subDomainAvailable === false) {
      continueHint = avail.subDomainReason || 'Subdomain unavailable';
    }
  } else if (state.currentStep === 6) {
    canContinue = Boolean(state.selectedRepo) && canProceedFromStep5(state);
  }

  const handleSubmitWizard = async ({ deployNow }) => {
    if (!state.selectedRepo || submittingMode) return;
    if (partialCreatedProject?.id) {
      allowNextNavigation();
      navigate(`/project/${partialCreatedProject.id}`);
      return;
    }

    try {
      setSubmittingMode(deployNow ? 'deploy' : 'create');
      setSubmitError('');

      const payload = {
        repositoryId: state.selectedRepo.id || state.selectedRepo.repoId,
        name: String(state.projectName || '').trim(),
        subDomain: String(state.subDomain || '').trim().toLowerCase(),
        productionBranch:
          state.productionBranch || state.selectedBranch || state.defaultBranch || 'main',
        autoDeploy: Boolean(state.autoDeploy),
        rootDirectory: state.selectedRootDirectory || '/',
        framework: state.framework || 'custom',
        installCommand: state.installCommand ?? '',
        buildCommand: state.buildCommand ?? '',
        outputDirectory: state.outputDirectory || '.',
        nodeVersion: state.nodeVersion || 'auto',
        envVars: serializeWizardEnvPayload(state.envVars),
        deployNow,
      };

      const result = await api.createProject(payload);
      if (result?.deployment?.deploymentId) {
        allowNextNavigation();
        dispatch({ type: 'RESET_WIZARD' });
        navigate(`/deployment/${result.deployment.deploymentId}`);
        return;
      }

      if (result?.deploymentError && result?.project?.id) {
        setPartialCreatedProject(result.project);
        setSubmitError(result.deploymentError);
        return;
      }

      if (result?.project?.id) {
        allowNextNavigation();
        dispatch({ type: 'RESET_WIZARD' });
        navigate(`/project/${result.project.id}`);
      }
    } catch (err) {
      setSubmitError(err.message || 'Failed to create project');
    } finally {
      setSubmittingMode(null);
    }
  };

  return (
    <WizardShell
      canContinue={canContinue}
      continueHint={continueHint}
      submittingMode={submittingMode}
      disableActions={Boolean(partialCreatedProject?.id)}
      onCreateOnly={() => handleSubmitWizard({ deployNow: false })}
      onCreateAndDeploy={() => handleSubmitWizard({ deployNow: true })}
    >
      {state.currentStep === 1 && <RepositorySelectStep />}
      {state.currentStep === 2 && <BranchAndRootStep />}
      {state.currentStep === 3 && <BuildSettingsStep />}
      {state.currentStep === 4 && <EnvVarsStep />}
      {state.currentStep === 5 && <NameAndSubdomainStep />}
      {state.currentStep === 6 && (
        <ReviewAndCreateStep
          submitting={Boolean(submittingMode)}
          submitError={submitError}
          partialCreatedProject={partialCreatedProject}
        />
      )}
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
