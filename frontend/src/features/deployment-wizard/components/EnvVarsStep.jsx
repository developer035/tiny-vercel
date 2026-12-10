import React, { useState } from 'react';
import { Shield, AlertCircle } from 'lucide-react';
import EnvVarsEditor from '../../../components/EnvVarsEditor';
import { useWizard } from '../WizardContext';
import { validateEnvVarsList } from '../wizardState';

export default function EnvVarsStep() {
  const { state, dispatch } = useWizard();
  const [activeScope, setActiveScope] = useState('PRODUCTION');

  const envVarsByScope = state.envVars || { PRODUCTION: [], PREVIEW: [], DEPLOYMENT: [] };
  const currentVars = envVarsByScope[activeScope] || [];
  const validationError = validateEnvVarsList(currentVars);

  const countsByScope = {
    PRODUCTION: envVarsByScope.PRODUCTION?.length || 0,
    PREVIEW: envVarsByScope.PREVIEW?.length || 0,
    DEPLOYMENT: envVarsByScope.DEPLOYMENT?.length || 0,
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="rounded-lg border border-zinc-800 bg-[#101014] px-4 py-3.5 flex items-start gap-2.5 text-xs text-zinc-300 leading-relaxed">
        <Shield className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
        <span>
          Configure optional build and runtime variables per scope. <strong className="text-white">CONFIG</strong> values can be shown anytime with the eye toggle, while <strong className="text-white">SECURE</strong> values stay permanently hidden after creation and are encrypted with your public key.
        </span>
      </div>

      {validationError && (
        <div className="rounded-lg border border-rose-900/60 bg-rose-950/20 px-4 py-2.5 flex items-center gap-2 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      <div className="rounded-xl border border-zinc-800 bg-[#0d0d10] p-4 sm:p-5">
        <EnvVarsEditor
          envs={currentVars}
          environmentType={activeScope}
          onEnvironmentChange={setActiveScope}
          countsByScope={countsByScope}
          badge="Stored in setup state until Step 6 creates the project"
          onChange={(updated) =>
            dispatch({
              type: 'UPDATE_ENV_VARS',
              payload: {
                environmentType: activeScope,
                variables: updated,
              },
            })
          }
        />
      </div>
    </div>
  );
}
