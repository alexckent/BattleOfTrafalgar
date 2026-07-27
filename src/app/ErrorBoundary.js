import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { Component } from 'react';
import { collectDiagnostics, recordError } from '@/app/diagnostics';
import { purgeOfflinePackage } from '@/offline/register';
import { resetLocalSettings } from '@/app/store';
/**
 * Error boundary.
 *
 * A failure in the renderer or in the data must produce an explanation and a
 * way out, never a blank screen. Diagnostics are collected locally and can be
 * copied by the user; nothing is transmitted anywhere.
 */
export class ErrorBoundary extends Component {
    state = { error: null, info: null };
    static getDerivedStateFromError(error) {
        return { error, info: null };
    }
    componentDidCatch(error, info) {
        recordError(error, info.componentStack ?? undefined);
        this.setState({ info: info.componentStack ?? null });
    }
    copyDiagnostics = async () => {
        const text = collectDiagnostics();
        try {
            await navigator.clipboard.writeText(text);
        }
        catch {
            // Clipboard refused: show it instead so it can be selected by hand.
            window.prompt('Copy the diagnostic report below', text);
        }
    };
    hardReset = async () => {
        resetLocalSettings();
        await purgeOfflinePackage();
        location.reload();
    };
    render() {
        const { error } = this.state;
        if (!error)
            return this.props.children;
        return (_jsx("div", { className: "fatal", role: "alert", children: _jsxs("div", { className: "fatal__inner", children: [_jsxs("h1", { children: ["Something went wrong", this.props.area ? ` in the ${this.props.area}` : ''] }), _jsx("p", { className: "fatal__lead", children: "The application hit an error it could not recover from. Your settings and the offline package are untouched unless you choose to reset them below." }), _jsx("pre", { className: "fatal__message", children: error.message }), _jsxs("div", { className: "fatal__actions", children: [_jsx("button", { type: "button", className: "btn btn--primary", onClick: () => location.reload(), children: "Reload the app" }), _jsx("button", { type: "button", className: "btn", onClick: () => void this.copyDiagnostics(), children: "Copy diagnostic report" }), _jsx("button", { type: "button", className: "btn btn--danger", onClick: () => void this.hardReset(), children: "Reset settings and offline cache" })] }), _jsxs("details", { className: "fatal__details", children: [_jsx("summary", { children: "Technical detail" }), _jsx("pre", { children: this.state.info ?? error.stack ?? 'No stack trace available.' })] }), _jsx("p", { className: "fatal__note", children: "No diagnostic information is sent anywhere. The report is only placed on your clipboard so that you can paste it into an email or a bug report yourself." })] }) }));
    }
}
