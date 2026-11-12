interface ToggleProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label?: string;
}

// Styled by .toggle-switch in globals.css: the global button rules (white background,
// !important) would otherwise make the "on" state look like "off"
export const Toggle: React.FC<ToggleProps> = ({ checked, onChange, label }) => {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={() => onChange(!checked)}
            className="toggle-switch"
        >
            <span className="toggle-knob" />
        </button>
    );
};
